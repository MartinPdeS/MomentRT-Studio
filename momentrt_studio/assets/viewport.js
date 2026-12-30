// Nominal material intervals in mm. The hypodermis continues below the skin stack.
function sampleLayers(model) {
  const d = model.depth;
  const layers =
    model.sample === "Skin"
      ? [
          ["Epidermis", 0, 0.2, "#f1b58a"],
          ["Dermis", 0.2, 1.7, "#da7a75"],
          ["Hypodermis", 1.7, d, "#eab65d"],
        ]
      : model.sample === "Layered"
        ? [
            ["Upper layer", 0, model.thickness, "#56d8bc"],
            ["Background", model.thickness, d, "#528fe5"],
          ]
        : [["Sample", 0, d, "#519ff5"]];
  return layers
    .filter(([, start]) => start < d)
    .map(([name, start, end, color], i) => ({
      name,
      start,
      end: Math.min(d, end),
      color,
      id: "layer" + i,
    }));
}

function overlayState(tab) {
  if (!tab.result.geometry) {
    const hidden = new Set(tab.hidden);
    if (hidden.has("Sample")) for (const layer of sampleLayers(tab.model)) hidden.add(layer.id);
    hidden.add("mesh");
    tab.result.geometry = { hidden, opacity: 0.3 };
  }
  return tab.result.geometry;
}
// Orthographic coordinates use millimetres, with +z directed into the sample.
class Workbench {
  constructor(container, select, move, owner = null) {
    this.container = container;
    this.select = select;
    this.move = move;
    this.canvas = container.querySelector("#drawing,.drawing");
    this.ctx = this.canvas.getContext("2d");
    this.volume = container.querySelector("#volume,.volume");
    this.probe = document.querySelector("#probe");
    this.legend = $("legend");
    this.owner = owner;
    this.pan=[0,0];
    ScientificStudio.registerPicker(this.canvas,{
      unit:"mm",
      project:point=>this.project(...point),
      pick:e=>{
        const m=this.tab.model;
        if(this.field){
          const sample=this.gridRenderer?.pick(e.offsetX,e.offsetY);
          if(!sample)return;
          const value=sampleGrid(this.field,...sample);
          if(!Number.isFinite(value))return;
          return {point:[(sample[0]-.5)*m.width,(sample[1]-.5)*m.width,sample[2]*m.depth],
            label:(this.gridPlot?.view==="Volume"?"Top face · ":"")+value.toPrecision(5)+" "+(this.field.unit??"W/m²")};
        }
        const item=this.hit(e)?.item;
        if(item)return {point:[item.x,item.y,item.z??0],label:"Center · "+[item.x,item.y,item.z??0].map(n=>+n.toPrecision(4)).join(", ")+" mm"};
        const xy=this.plane(e,0);
        if(xy&&Math.max(...xy.map(Math.abs))<=m.width/2)return {point:[...xy,0]};
      }
    });
    this.alternate = container.id === "alternate";
    if (owner) this.legend = document.createElement("div");
    if (owner && !this.alternate) {
      for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "wheel"])
        this.canvas.addEventListener(
          type,
          (event) => {
            event.preventDefault();
            if (type === "pointerdown") this.canvas.setPointerCapture(event.pointerId);
            if (type === "pointermove" && !owner.drag) {
              this.read(event);
              return;
            }
            owner.canvas["on" + type](event);
          },
          { passive: false },
        );
      return;
    }
    this.reset(this.alternate ? "top" : "iso");
    if (this.alternate) {
      // Linked gestures use the main camera, just like project comparisons.
      for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "wheel"]) {
        this.canvas.addEventListener(type, event => {
          if (!this.tab.linkCameras || (type === "pointermove" && !owner.drag)) return;
          event.stopImmediatePropagation();
          if (type === "pointerdown") this.canvas.setPointerCapture(event.pointerId);
          owner.canvas["on" + type](event);
        }, {passive:false});
      }
    }
    new ResizeObserver(() => this.draw()).observe(container);
    this.canvas.ondblclick = (e) => {
      if (this.alternate) return (this.tab.linkCameras ? owner : this).reset("top");
      if (this.tab.tool === "measure") return;
      const hit = this.hit(e);
      if(this.field){
        const point=this.gridRenderer?.pick(e.offsetX,e.offsetY);
        if(point){
          const m=this.tab.model;
          this.pan=[0,0];
          this.focusPoint=[(point[0]-.5)*m.width,(point[1]-.5)*m.width,point[2]*m.depth];
          this.fitFront=false;
          this.zoom=2.34;
          this.draw();
          return;
        }
      }
      if (!hit?.item) return this.reset();
      this.pan=[0,0];
      this.focusPoint = [hit.item.x, hit.item.y, hit.item.z ?? 0];
      this.fitFront = false;
      this.zoom = 2;
      this.draw();
    };
    this.canvas.oncontextmenu = (e) => {
      if (this.alternate) return e.preventDefault();
      const hit = this.hit(e);
      if (!hit?.item) return;
      e.preventDefault();
      const hidden = this.field || this.flux ? overlayState(this.tab).hidden : this.tab.hidden;
      hidden.add(hit.type + hit.index);
      render();
      this.draw();
    };
    this.canvas.onpointerleave = () => {
      (this.owner??this).trackProfile?.(null);
      this.probe.dispatchEvent(new CustomEvent("field-sample",{bubbles:true,detail:{value:null}}));
      this.probe.textContent = this.flux ? this.flowHint : "";
      if (!this.hovered) return;
      this.hovered = null;
      this.draw();
    };
    this.canvas.onpointerdown = (e) => {
      cancelAnimationFrame(this.animation);
      const fromPeer = e.target !== this.canvas || this.alternate;
      if (this.alternate) this.canvas.setPointerCapture(e.pointerId);
      if(e.button===1){
        e.preventDefault();
        if(!fromPeer)this.canvas.setPointerCapture(e.pointerId);
        this.drag={pan:this.pan,x:e.offsetX,y:e.offsetY};
        return;
      }
      const plot=this.tab.fieldPlots?.[this.tab.view];
      if(!fromPeer&&this.field&&e.button===0&&(e.shiftKey||e.altKey)&&["Slice","Clip"].includes(plot?.view)){
        const axis=this.sliceAxis??2;
        const normal=plot.normal??[0,1,2].map(i=>Number(i===axis));
        const start=plot.normal?plot.offset??.5:this.slicePlanes?.[axis]??.5;
        ScientificStudio.planeDrag(e,this.canvas,normal,start,
          n=>{Object.assign(plot,{normal:n,offset:start,cross:false});this.draw()},
          offset=>{Object.assign(plot,{normal,offset,cross:false});this.draw()});
        this.canvas.addEventListener("lostpointercapture",()=>syncFieldTools(this.tab,true),{once:true});
        return;
      }
      const obj = fromPeer ? null : this.hit(e);
      if (this.field && this.tab.drawLine && !fromPeer) {
        const point = this.plane(e, 0);
        if (!point || point.some((v) => Math.abs(v) > this.tab.model.width / 2))
          return notify("Choose a point on the top surface");
        if (!this.tab.lineStart) {
          this.tab.lineStart = [...point, 0];
          this.probe.textContent = "Select the second endpoint";
        } else {
          this.tab.line = [...this.tab.lineStart, ...point, 0].map((v) => +v.toFixed(5));
          this.tab.lineStart = null;
          this.tab.drawLine = false;
          this.probe.textContent = "";
          dashboard();
        }
        this.draw();
        return;
      }
      if (!fromPeer && this.tab.view === "system" && this.tab.tool === "measure" && obj) {
        const points = (this.tab.measurePoints ??= []);
        if (points.length === 3) points.length = 0;
        const {x,y,z=0} = obj.item;
        if (points.length && points.at(-1).every((n,i)=>n===[x,y,z][i])) return;
        points.push([x,y,z]);
        this.draw();
        return;
      }
      if (e.altKey && obj?.item) {
        this.canvas.oncontextmenu(e);
        return;
      }
      if (obj?.type === "detectors" && this.tab.group === "Results") {
        this.select(obj.type, obj.index);
        return;
      }
      if (obj && this.tab.group === "Results") return;
      if (obj?.item && e.shiftKey && obj.type === this.tab.selection) {
        const selected = this.tab.selected;
        if (selected.has(obj.index)) selected.delete(obj.index);
        else selected.add(obj.index);
        this.tab.arranging = true;
        render();
        this.draw();
        return;
      }
      if (obj && !obj.handle && (e.metaKey || e.ctrlKey)) this.tab.tool = "scale";
      if (!fromPeer) this.canvas.setPointerCapture(e.pointerId);
      this.drag = { x: e.offsetX, y: e.offsetY, az: this.az, el: this.el, obj };
      if (obj) {
        const tool = this.tab.tool;
        if(tool==="select")this.tab.tool="move";
        this.select(obj.type, obj.index);
        if (tool==="scale" && this.tab.tool!=="scale") {
          this.tab.tool="scale";
          render();
          this.draw();
        }
        this.drag.origin = this.plane(e, obj.item.z || 0);
      }
    };
    this.canvas.onpointermove = (e) => {
      const drag = this.drag;
      if(drag?.pan){
        this.pan=[drag.pan[0]+(e.offsetX-drag.x)/e.target.clientWidth,
          drag.pan[1]+(e.offsetY-drag.y)/e.target.clientHeight];
        this.draw();
        return;
      }
      if (!drag) {
        const hit = this.hit(e);
        this.canvas.style.cursor = this.tab.drawLine ? "crosshair" : hit ? "move" : "grab";
        if (this.hovered !== hit?.item) {
          this.hovered = hit?.item;
          this.draw();
        }
        if (hit?.item && !this.tab.drawLine) {
          (this.owner??this).trackProfile?.(null);
          this.probe.textContent =
            (hit.item.label || types[hit.type] + " " + (hit.index + 1)) +
            " · Double-click to focus · Right-click to hide";
          return;
        }
        this.read(e);
        return;
      }
      const { obj, x, y } = drag;
      if (obj?.handle) {
        if (this.tab.busy) return;
        const distance = ((e.offsetX - x) * obj.dx + (e.offsetY - y) * obj.dy) / this.scale / obj.projection;
        const m = this.tab.model;
        const item = obj.item,
          key = obj.handle;
        let v = item[key] + (key.startsWith("size") ? 2 : 1) * distance;
        if (this.tab.snap === "Grid") v = Math.round(v / m.step) * m.step;
        if (key.startsWith("size")) {
          const axis = key.at(-1).toLowerCase();
          const max = axis==="z" ? 2*Math.min(item.z,m.depth-item.z) : m.width-2*Math.abs(item[axis]);
          v = Math.min(max,Math.max(0.01,v));
        } else if (key === "radius")
          v = Math.max(
            0.01,
            Math.min(
              v,
              m.width / 2 - Math.abs(item.x),
              m.width / 2 - Math.abs(item.y),
              item.z ?? Infinity,
              m.depth - (item.z ?? -Infinity),
            ),
          );
        else if (key === "z") {
          const halfDepth = item.radius ?? item.sizeZ / 2;
          v = Math.min(m.depth - halfDepth, Math.max(halfDepth, v));
        } else v = this.snapPosition(key, v, item);
        this.pending = { ...item, [key]: +v.toFixed(3) };
        this.probe.textContent = key + " · " + this.pending[key] + " mm";
      } else if (obj) {
        if (this.tab.busy || !drag.origin || this.tab.tool==="scale" || Math.hypot(e.offsetX-x,e.offsetY-y)<3) return;
        const pos = this.plane(e, obj.item.z || 0);
        if (!pos) return;
        this.pending = { ...obj.item };
        for (const [i, key] of ["x", "y"].entries())
          this.pending[key] = +this.snapPosition(key, obj.item[key] + pos[i] - drag.origin[i], obj.item).toFixed(3);
        this.probe.textContent = `x ${this.pending.x} · y ${this.pending.y} mm`;
      } else {
        this.fitFront = false;
        this.az = drag.az - (e.offsetX - x) * 0.009;
        this.el = Math.max(-Math.PI/2, Math.min(Math.PI / 2, drag.el + (e.offsetY - y) * 0.008));
      }
      this.draw();
    };
    this.canvas.onpointerup = () => {
      const obj = this.drag?.obj,
        pending = this.pending;
      this.pending = this.drag = null;
      if (obj && pending && !this.tab.busy) this.move(obj, pending);
      this.draw();
    };
    this.canvas.onpointercancel = () => {
      this.pending = this.drag = null;
      this.draw();
    };
    this.canvas.onwheel = (e) => {
      cancelAnimationFrame(this.animation);
      e.preventDefault();
      this.fitFront = false;
      const next=Math.max(.12,Math.min(80,this.zoom*ScientificStudio.wheelInput(e).factor));
      this.pan=[e.offsetX/e.target.clientWidth,e.offsetY/e.target.clientHeight].map((at,i)=>
        this.pan[i]+(at-.5-this.pan[i])*(1-next/this.zoom));
      this.zoom=next;
      this.draw();
    };
  }
  snapPosition(key, value, item) {
    const m = this.tab.model;
    if (this.tab.snap === "Grid") value = Math.round(value / m.step) * m.step;
    if (this.tab.snap === "Axes & contacts") {
      const positions = [
        0,
        ...[...m.sources, ...m.detectors].filter((other) => other !== item).map((other) => other[key]),
      ];
      for (const pos of positions)
        if (Math.abs(pos - value) * this.scale < 10) {
          value = pos;
          break;
        }
    }
    const limit = Math.max(0, m.width / 2 - (item.radius ?? (key === "x" ? item.sizeX : item.sizeY) / 2));
    return Math.max(-limit, Math.min(limit, value));
  }
  pair(reference, field) {
    const second = $("second");
    second.hidden = false;
    const peer = (this.peer ??= new Workbench(second, null, null, this));
    peer.tab = {
      ...reference,
      view: current.view,
      group: "Results",
      selection: null,
      result: { ...reference.result, detector: current.result.detector },
    };
    peer.field = field;
    peer.flux = null;
    for (const [container, name] of [
      [this.container, current.model.name],
      [second, reference.model.name],
    ]) {
      const label = container.querySelector(".viewName");
      label.textContent = name;
      label.hidden = false;
    }
  }
  unpair() {
    if (this.peer) {
      this.peer.field = null;
      this.peer.tab = null;
    }
    $("second").hidden = true;
    this.container.querySelector(".viewName").hidden = true;
  }
  reset(preset = "iso") {
    cancelAnimationFrame(this.animation);
    this.focusPoint = null;
    this.pan=[0,0];
    const az =
      typeof preset === "object"
        ? preset.az
        : ({ iso: Math.PI / 4, left: Math.PI, right: 0, back: Math.PI / 2 }[preset] ?? -Math.PI / 2);
    const el = typeof preset === "object" ? preset.el : preset === "iso" ? 0.56 : preset === "top" ? Math.PI / 2 : 0;
    const start = performance.now(),
      from = this.az ?? az,
      tilt = this.el ?? el,
      zoom = this.zoom ?? 1;
    const delta = Math.atan2(Math.sin(az - from), Math.cos(az - from));
    this.fitFront = false;
    const tick = (now) => {
      const t =
        !this.tab || matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : Math.min(1, (now - start) / 270);
      const k = t * t * (3 - 2 * t);
      this.az = from + delta * k;
      this.el = tilt + (el - tilt) * k;
      this.zoom = zoom + (1 - zoom) * k;
      if (t === 1) {
        this.az = az;
        this.el = el;
        this.fitFront = preset === "front";
      }
      this.draw();
      if (t < 1) this.animation = requestAnimationFrame(tick);
    };
    tick(start);
  }
  drawCube() {
    const cube = $("cube");
    const orientation = [this.az, this.el].join();
    if (cube.dataset.orientation === orientation) return;
    cube.dataset.orientation = orientation;
    // The sample coordinate system uses positive depth into the material.
    ScientificStudio.projectAxes(cube.querySelector("svg"),this.right,[this.down[0],this.down[1],-this.down[2]]);
  }
  drawHandles() {
    const tab = this.tab,
      m = tab.model,
      part = tab.group === "Sample" ? tab.samplePart : null,
      type = part?.type ?? tab.selection,
      index = part?.index ?? tab.index;
    const item = m[type]?.[index];
    if (!item || tab.tool==="select" || tab.selected.size>1 || this.field || this.flux || tab.hidden.has(type + index)) return;
    const center = this.pending ?? item;
    const ctx = this.ctx;
    ctx.save();
    ctx.font = "bold 11px system-ui";
    const scaling = tab.tool==="scale";
    const handles = scaling ? (center.sizeX !== undefined ? ["sizeX","sizeY","sizeZ"] : ["radius"]) : ["x","y","z"];
    for (const [axis, key] of handles.entries()) {
      const i = key === "radius" ? 3 : axis;
      if ((key === "z" && type !== "spheres") || (key === "radius" && center.sizeX !== undefined)) continue;
      const [x, y] = this.project(center.x, center.y, center.z ?? 0);
      const color = ScientificStudio.handleColors[i];
      const projection = i === 3 ? 1 : Math.hypot(this.right[i], this.down[i]);
      if (projection < 0.15) continue;
      const dx = i === 3 ? -0.8 : this.right[i] / projection,
        dy = i === 3 ? -0.6 : this.down[i] / projection;
      const length = scaling ? Math.max(24,center[key]*this.scale*projection/(i===3?1:2)) : 54;
      const px = x + length * dx,
        py = y + length * dy;
      this.path(
        [
          [x, y],
          [px, py],
        ],
        null,
        color,
        1.6,
      );
      const path = new Path2D();
      if (scaling) path.roundRect(px-9,py-9,18,18,3);
      else path.arc(px, py, 9, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill(path);
      ctx.fillStyle = "#101823";
      ctx.fillText(key.startsWith("size") ? key.at(-1) : key[0].toUpperCase(), px, py + 4);
      this.objects.push({ path, handle: key, dx, dy, projection, item, type, index, px, py });
    }
    if (!scaling && type !== "spheres") {
      for (const other of m[type === "sources" ? "detectors" : "sources"]) {
        const a = this.project(center.x, center.y, 0),
          b = this.project(other.x, other.y, 0);
        ctx.setLineDash([3, 5]);
        this.path([a, b], null, "#87b6d6");
        const x = (a[0] + b[0]) / 2,
          y = (a[1] + b[1]) / 2;
        ctx.fillStyle = "#0d1729";
        ctx.fillRect(x - 28, y + 3, 56, 17);
        ctx.fillStyle = "white";
        ctx.fillText(Math.hypot(center.x - other.x, center.y - other.y).toFixed(2) + " mm", x, y + 15);
      }
    }
    ctx.restore();
  }
  drawMesh(opacity,color) {
    const {mesh,cellData}=this.tab.plots;
    if(!mesh||!cellData)return;
    const {view,cut,planes,axis,oblique}=this.gridPlot;
    const {width,depth}=this.tab.model;
    if(this.overlayMesh?.mesh!==mesh){
      const trace=mesh.data.find(t=>t.name==="Sample boundary");
      const [x,y,z,i,j,k]=["x","y","z","i","j","k"].map(key=>meshColumn(trace[key]));
      const points=Array.from(x,(px,index)=>[px,y[index],z[index]-depth/2]);
      this.overlayMesh={mesh,points,nodes:meshColumn(cellData.nodes),i,j,k};
    }
    const cache=this.overlayMesh;
    const key=JSON.stringify([view,cut,planes,axis,oblique]);
    if(cache.key!==key){
      const {points,nodes,i,j,k}=cache;
      const faces=[];
      if(view==="Surface"){
        for(let n=0;n<i.length;n++)faces.push([points[i[n]],points[j[n]],points[k[n]]]);
      }else{
        const cuts=view==="Slice"&&!oblique&&axis===-1?
          planes.map((v,d)=>[+(d===0),+(d===1),+(d===2),(v-.5)*(d===2?depth:width)]):[cut];
        for(const plane of cuts){
          intersectCells(points,nodes,plane.slice(0,3),plane[3],polygon=>faces.push(polygon));
        }
      }
      Object.assign(cache,{key,faces});
    }
    const linked=$("linkedSection");
    const inset=!this.owner&&!linked.hidden?linked.getContext("2d"):null;
    const ctx=this.ctx;
    ctx.beginPath();
    inset?.beginPath();
    for(const face of cache.faces){
      const center=face.reduce((p,q)=>p.map((v,i)=>v+q[i]/face.length),[0,0,0]);
      if(inset && Math.abs(center[0]*cut[0]+center[1]*cut[1]+center[2]*cut[2]-cut[3])<1e-6*width){
        inset.moveTo(...this.sectionProject(face[0]));
        for(let i=1;i<face.length;i++)inset.lineTo(...this.sectionProject(face[i]));
        inset.closePath();
      }
      // Skip the far side of the sample and faces hidden by a nearer cut.
      const hit=this.gridRenderer.pick(...this.project(center[0],center[1],center[2]+depth/2));
      if(!hit||hit.some((v,i)=>Math.abs((v-.5)*(i===2?depth:width)-center[i])>1e-5*width))continue;
      const path=face.map(([x,y,z])=>this.project(x,y,z+depth/2));
      ctx.moveTo(...path[0]);
      for(let i=1;i<path.length;i++)ctx.lineTo(...path[i]);
      ctx.closePath();
    }
    for(const context of inset?[ctx,inset]:[ctx]){
      context.save();
      context.globalAlpha=opacity;
      context.strokeStyle=color;
      context.lineWidth=.85;
      context.stroke();
      context.restore();
    }
  }
  drawStreams(flux,plot) {
    const {region="all",density=ScientificStudio.fieldDefaults.density}=plot;
    const m = this.tab.model;
    // Integrate directions from nearby sampled FEM vectors, never extrapolate past the sample.
    if (flux.paths?.density !== density || flux.paths?.region !== region) {
      const step = Math.min(m.width, m.depth) / 50;
      const lines = [];
      for (const [index, s] of m.sources.entries()) {
        if (region !== "all" && index !== Number(region)) continue;
        for (let i = 0; i < density; i++) {
          const seed=[s.x+((2*i)/(density-1)-1)*s.radius,s.y,.01];
          const radius=Math.max(m.step,Math.max(m.width,m.depth)/10);
          const line=this.traceStreamline(seed,step,([x,y,z])=>{
            if(Math.max(Math.abs(x),Math.abs(y))>m.width/2 || z<0 || z>m.depth)return;
            const vector=[0,0,0];
            for(const a of flux.samples){
              const d=(a[0]-x)**2+(a[1]-y)**2+(a[2]-z)**2;
              if(d>radius**2)continue;
              for(let j=0;j<3;j++)vector[j]+=a[3+j]/(d+step**2);
            }
            const norm=Math.hypot(...vector);
            if(norm)return {dir:vector.map(v=>v/norm),norm,magnitude:norm};
          },undefined,110).points;
          if(line.length<2)continue;
          lines.push(line);
        }
      }
      flux.paths = { lines, density, region };
    }
    for (const line of flux.paths.lines) {
      const points = line.map((p) => this.project(...p));
      this.path(points, null, "#61ddd8cf", 1.6);
      if(this.flux&&plot.animate){
        const [x,y]=points[Math.floor(performance.now()/55)%points.length];
        this.ctx.fillStyle="#ffffff";
        this.ctx.beginPath();
        this.ctx.arc(x,y,2.7,0,Math.PI*2);
        this.ctx.fill();
      }
      for (let i = 6; i < points.length; i += 13) {
        const [x, y] = points[i],
          angle = Math.atan2(y - points[i - 1][1], x - points[i - 1][0]);
        const end = (a) => [x - 7 * Math.cos(a), y - 7 * Math.sin(a)];
        this.path([end(angle - 0.5), [x, y], end(angle + 0.5)], null, "#81fff2", 2);
      }
    }
  }
  plane(e, z) {
    const [x, y] = this.center;
    const u = (e.offsetX - x) / this.scale;
    const v = (e.offsetY - y) / this.scale;
    const directionZ = this.ray[2] + this.perspective * v * this.down[2];
    if (Math.abs(directionZ) < 1e-6) return null;
    const distance = (z - this.tab.model.depth / 2 - v * this.down[2]) / directionZ;
    if (1 + this.perspective * distance <= 0) return null;
    return [0, 1].map(
      (i) => (u * this.right[i] + v * this.down[i]) * (1 + this.perspective * distance) + distance * this.ray[i],
    );
  }
  hit(e) {
    return this.objects?.findLast((o) =>
      this.ctx.isPointInPath(o.path, e.offsetX * this.ratio, e.offsetY * this.ratio),
    );
  }
  read(e) {
    const m = this.tab.model,
      grid = this.field;
    if (this.flux) {
      const arrow = this.arrows.find(({ px, py }) => Math.hypot(e.offsetX - px, e.offsetY - py) < 16);
      if (!arrow) {
        this.probe.textContent = this.flowHint;
        return;
      }
      const { sample, magnitude } = arrow;
      const coords = sample
        .slice(0, 3)
        .map((v) => +v.toFixed(2))
        .join(", ");
      const components = sample
        .slice(3)
        .map((v) => +v.toPrecision(3))
        .join(", ");
      this.probe.textContent = `(${coords}) mm · J = (${components}) W/m² · |J| = ${+magnitude.toPrecision(4)} W/m²`;
      return;
    }
    if(grid){
      const point=this.gridRenderer?.pick(e.offsetX,e.offsetY);
      const value=point && sampleGrid(grid,...point);
      this.probe.dispatchEvent(new CustomEvent("field-sample",{bubbles:true,detail:{value}}));
      if(!point || !Number.isFinite(value)){(this.owner??this).trackProfile?.(null);this.probe.textContent="";return}
      const mm=[(point[0]-.5)*m.width,(point[1]-.5)*m.width,point[2]*m.depth];
      (this.owner??this).trackProfile?.(mm);
      this.probe.textContent=`${this.gridPlot?.view==="Volume"?"Top face":this.gridPlot?.view==="Isosurface"?"First crossing":"Interpolated"} (${mm.map(n=>n.toFixed(2)).join(", ")}) mm · ${value.toPrecision(4)} ${grid.unit??"W/m²"}`;
      return;
    }
    const xy=this.plane(e,0);
    this.probe.textContent=xy && Math.max(...xy.map(Math.abs))<=m.width/2 ?
      `x ${xy[0].toFixed(2)} · y ${xy[1].toFixed(2)} mm` : "";
  }
  project(x, y, z) {
    const dz = z - this.tab.model.depth / 2;
    const scale = this.scale / (1 + this.perspective * (x * this.ray[0] + y * this.ray[1] + dz * this.ray[2]));
    return [
      this.center[0] + scale * (x * this.right[0] + y * this.right[1]),
      this.center[1] + scale * (x * this.down[0] + y * this.down[1] + dz * this.down[2]),
    ];
  }
  path(points, fill, stroke, width = 1) {
    const ctx = this.ctx,
      p = new Path2D();
    points.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
    if (fill) {
      p.closePath();
      ctx.fillStyle = fill;
      ctx.fill(p);
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke(p);
    }
    return p;
  }
  cameraPose() {
    const {az,el,zoom,fitFront,pan,focusPoint} = this;
    return {az,el,zoom,fitFront,pan,focusPoint};
  }
  show(tab, field) {
    if (this.tab !== tab) {
      cancelAnimationFrame(this.animation);
      if (this.tab) this.tab.camera = this.cameraPose();
      this.pan=[0,0];
      Object.assign(this,tab.camera ?? {az:Math.PI/4,el:.56,zoom:1,fitFront:false,focusPoint:null});
    }
    this.legend.oncontextmenu = null;
    this.range = null;
    this.stopSlices();
    this.flux = tab.view === "flux" ? tab.result.flux : null;
    this.tab = tab;
    this.marker = null;
    this.fieldView = tab.view;
    this.field = field;
    $("isoBox").hidden=true;
    if (field) $("isoUnit").textContent = field.unit === "dimensionless" ? "" : field.unit ?? "W/m²";
    $("comparisonTools").hidden = this.volume.hidden = this.legend.hidden = !field;
    if (field) {
      this.min = Infinity;
      this.max = -Infinity;
      for (const grid of [field,this.peer?.field]) {
        if (!grid) continue;
        for (const v of grid.values) {
          this.min = Math.min(this.min,v);
          this.max = Math.max(this.max,v);
        }
      }
      if (this.peer?.field) {
        if (this.peer.field.signed) field = this.field = { ...field, signed: true };
        if (field.signed) this.peer.field = { ...this.peer.field, signed: true };
      }

      if (field.signed) {
        this.max = Math.max(this.max, -this.min);
        this.min = -this.max;
      }
      this.logAvailable=this.min>0 && !(field.nodalMinimum<=0 || this.peer?.field?.nodalMinimum<=0);
      syncFieldTools(tab,true);
    }
    this.probe.textContent = "";
    if (this.flux) {
      this.flowHint =
        this.tab.fieldPlots.flux.mode === "Streamlines"
          ? "Approximate streamlines from sampled flux · Arrows indicate direction"
          : "Arrows show projected direction · Color shows strength";
      this.probe.textContent = this.flowHint;
      this.legend.hidden = false;
      syncFieldTools(tab,true);
      this.fluxValues = this.flux.samples.map(([, , , x,y,z])=>Math.hypot(x,y,z));
    }
    this.draw();
  }
  stopSlices() {
    if (!this.slicePlanes && !$("slicePlayback").childElementCount) return;
    this.slicePlanes = null;
    ScientificStudio.mountSlices($("slicePlayback"), null);
  }
  colorLimits(values,colors,unit,low,high,scaleFactor,log=false) {
    ScientificStudio.mountScale(this.legend, {
      values,colors,unit,low,high,scaleFactor,log,logFloor:0,manual:!!this.range,
      reference:this.peer?.field?.values,
      reset:()=>{this.range=null;syncFieldTools(this.tab,true);this.draw()},
      set:([a,b])=>{
        if(this.field?.signed){
          const radius=Math.abs(a!==low?a:b);
          if(!radius)return;
          this.range=[-radius,radius];
        } else this.range=[a,b];
        syncFieldTools(this.tab,true);
        this.draw();
      },
    });
  }
  draw() {
    if(!this.owner){
      const plot=this.tab?.fieldPlots?.[this.tab.view];
      $("linkedSection").hidden=!(this.field&&!this.peer?.field&&plot?.view==="Slice"&&plot.linked);
    }
    const w = this.container.clientWidth,
      h = this.container.clientHeight;
    if (!this.tab || w < 60 || h < 60 || this.container.hidden) return;
    const m = this.tab.model,
      d = m.depth,
      a = m.width / 2,
      ctx = this.ctx;
    this.ratio = Math.min(2, Math.max(devicePixelRatio, w*h<1200000 ? 1.5 : 1));
    const width=Math.floor(w*this.ratio), height=Math.floor(h*this.ratio);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width=width;
      this.canvas.height=height;
    }
    ctx.setTransform(this.ratio,0,0,this.ratio,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.setLineDash([]);
    ctx.globalAlpha=1;
    this.center = [w / 2, h / 2];
    this.perspective = (this.owner ?? this).tab.perspective ? 1 / (2.4 * Math.hypot(m.width, d)) : 0;
    // Fit the projected bounding sphere above the geometry toolbar, independently of orbit angle.
    const radius = Math.hypot(a, a, d / 2);
    const diameter = 2 * radius / Math.sqrt(1 - (radius * this.perspective) ** 2);
    const clearance = this.tab.view === "system" ? 70 : 42;
    const baseScale = Math.min((w - 48) / (2.85 * a), Math.max(h * .5, h - 2 * clearance) / diameter);
    if (this.fitFront) {
      const fit = Math.min((w - 48) / m.width, Math.max(h * 0.5, h - 128) / d);
      this.zoom = fit / baseScale;
    }
    this.scale = this.zoom * baseScale;
    const c = Math.cos(this.az),
      s = Math.sin(this.az),
      u = Math.sin(this.el),
      v = Math.cos(this.el);
    // Match the Mesh camera's azimuth from +x, with depth increasing into the sample.
    this.right = [-s, c, 0];
    this.down = [c * u, s * u, v];
    this.ray = [-c * v, -s * v, u];
    const camera = this.alternate ? this : this.owner ?? this;
    const focus = camera.focusPoint;
    if (focus) {
      const [x, y] = this.project(...focus);
      this.center = [w - x, h - y];
    }
    const pan=camera.pan;
    this.center[0]+=pan[0]*w;
    this.center[1]+=pan[1]*h;
    const light = document.documentElement.classList.contains("light");
    const ink = light ? "#284767" : "#b9d1ea",
      wire = light ? "#4177aa99" : "#85c4ff80";
    const square = (z) =>
      [
        [-a, -a],
        [a, -a],
        [a, a],
        [-a, a],
      ].map(([x, y]) => this.project(x, y, z));
    const top = square(0),
      bottom = square(d);
    ctx.font = "12px system-ui";
    ctx.textAlign = "center";
    if (!this.owner && this.peer?.field) {
      const p = this.peer;
      Object.assign(p, {
        az: this.az,
        el: this.el,
        zoom: this.zoom,
        fitFront: this.fitFront,
        min: this.min,
        max: this.max,
        range: this.range,
      });
      p.draw();
    }
    if (!this.owner && !$("alternate").hidden) {
      const other = this.other ??= new Workbench($("alternate"), null, null, this);
      if (other.tab !== this.tab) {
        cancelAnimationFrame(other.animation);
        Object.assign(other, this.tab.otherCamera ?? {
          az:-Math.PI/2, el:Math.PI/2, zoom:1, pan:[0,0], focusPoint:null, fitFront:false,
        });
      }
      for (const key of ["tab","field","fieldView","flux","fluxValues","min","max","range","logAvailable","marker"])
        other[key] = this[key];
      other.volume.hidden = this.volume.hidden;
      if (this.tab.linkCameras) {
        cancelAnimationFrame(other.animation);
        Object.assign(other, this.cameraPose());
      }
      other.draw();
    }
    if (this.alternate) this.tab.otherCamera = this.cameraPose();
    if (!this.owner) this.drawCube();
    if (this.tab.grid) {
      // Project the same centered Z-up floor as the mesh into depth-down sample space.
      const size = Math.max(m.width, d);
      const divisions = ScientificStudio.floorGrid(size, light, this.zoom).divisions;
      const key = [size, d, light, divisions].join();
      if (this.floorKey !== key) {
        this.floor = ScientificStudio.floorGridLayers(size, d, light, this.zoom);
        this.floorKey = key;
      }
      ctx.save();
      for (const {positions, color, opacity} of this.floor) {
        ctx.globalAlpha = opacity;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 0; i < positions.length; i += 6) {
          const z = d / 2 - positions[i+2];
          ctx.moveTo(...this.project(positions[i], positions[i+1], z));
          ctx.lineTo(...this.project(positions[i+3], positions[i+4], z));
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    if (this.field) this.renderVolume(w, h);
    else this.gridPlot=this.peakField=this.overlayMesh=null;
    const owner=this.owner??this;
    const plot=owner.tab.fieldPlots?.[owner.tab.view];
    const geometry = this.field || this.flux ? {...overlayState(this.tab)} : null;
    const view=this.flux?"Streamlines":plot?.view;
    if(geometry&&["Slice","Isosurface","Streamlines"].includes(view)){
      geometry.opacity=plot.ghost===false?0:(plot.shellOpacity??ScientificStudio.shellOpacity(view));
    }
    const layers = sampleLayers(m);
    if (geometry) {
      const visible = layers.filter((layer) => geometry.opacity>0&&!geometry.hidden.has(layer.id));
      const left = top.reduce((i, point, j) => (point[0] < top[i][0] ? j : i), 0);
      let lastLabel = -20;
      for (const { name, start, end, color } of visible) {
        const t = square(start),
          b = square(end);
        const stroke = color;
        ctx.save();
        ctx.globalAlpha = geometry.opacity;
        for (let i = 0; i < 4; i++) this.path([t[i], b[i]], null, stroke);
        for (const face of [t, b]) {
          if (u > 0.02) this.path([...face, face[0]], null, stroke, 1.2);
          else this.path([face[0], face[1]], null, stroke, 1.35);
        }
        ctx.globalAlpha = 1;
        if (layers.length > 1 && v > 0.14) {
          const x = t[left][0],
            y = (t[left][1] + b[left][1]) / 2;
          const width = ctx.measureText(name).width + 14;
          const px = Math.max(width / 2 + 5, x - width / 2 - 13);
          const py = Math.max(lastLabel + 22, Math.min(h - 15, Math.max(14, y)));
          lastLabel = py;
          this.path(
            [
              [x, y],
              [px, py],
            ],
            null,
            color,
            1,
          );
          ctx.fillStyle = "#101b28ed";
          ctx.beginPath();
          ctx.roundRect(px - width / 2, py - 9, width, 18, 4);
          ctx.fill();
          ctx.fillStyle = color;
          ctx.fillText(name, px, py + 4);
        }
        ctx.restore();
      }
    } else if (!this.tab.hidden.has("Sample")) {
      if (!this.field && !this.flux)
        for (const { start, end, color } of layers) {
          if (start >= d) continue;
          const t = square(start),
            b = square(Math.min(end, d));
          for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            this.path([t[i], t[j], b[j], b[i]], color + "24", color + "77");
          }
          this.path(t, color + "20", color + "aa");
        }
    }
    if (this.tab.frame && (geometry || !this.tab.hidden.has("Sample"))) {
      this.path(bottom, null, wire);
      top.forEach((p, i) => this.path([p, bottom[i]], null, wire));
      this.path(top, null, wire, 1.4);
    }
    if (this.field && plot.overlay && ["Surface","Slice","Clip"].includes(view)){
      const style=ScientificStudio.meshAppearance(light);
      this.drawMesh(plot.meshOpacity??style.meshOpacity,plot.meshColor??style.meshColor);
    }
    if (this.flux) this.drawFlux({ w, h, light });
    cancelAnimationFrame(this.markerFrame);
    if(this.flux&&plot.mode==="Streamlines"){
      this.drawStreams(this.flux,plot);
      if(plot.animate && !this.owner)this.markerFrame=requestAnimationFrame(()=>this.draw());
    }else if(this.field&&(!this.owner||this.alternate)&&!this.tab.comparison&&this.tab.view==="solve"&&!this.tab.result.effect&&this.tab.result.flux
      &&(view==="Slice"&&plot.sliceFlow||view==="Surface"&&plot.paths)){
      this.drawStreams(this.tab.result.flux,plot);
    }
    this.objects = [];
    const labels = [];
    for (const type of ["spheres", "sources", "detectors"]) {
      const ordered=m[type].map((item,index)=>({item,index}));
      if (type==="spheres") {
        const depth = ({item})=>item.x*this.ray[0]+item.y*this.ray[1]+item.z*this.ray[2];
        ordered.sort((a,b)=>depth(b)-depth(a));
      }
      ordered.forEach(({item,index}) => {
        if (geometry?.opacity===0 || (geometry?.hidden ?? this.tab.hidden).has(type + index)) return;
        const color = objectColor(type, item);
        const selected =
          this.hovered === item ||
          (this.tab.group === "Sample" && this.tab.samplePart?.type === type && this.tab.samplePart.index === index) ||
          (this.tab.selection === type && (this.tab.index === index || this.tab.selected.has(index))) ||
          (this.tab.group === "Results" &&
            type === "detectors" &&
            (this.tab.result.detector ?? "D1") === "D" + (index + 1));
        const shown = this.drag?.obj?.item === item && this.pending ? this.pending : item;
        const { x, y, z = 0, radius } = shown;
        const label = item.label || { sources: "S", detectors: "D", spheres: "I" }[type] + (index + 1);
        if (shown.sizeX !== undefined) {
          const corners = boxCorners(shown).map((point) => this.project(...point));
          const path = new Path2D();
          ctx.save();
          const opacity = geometry?.opacity ?? item.opacity ?? 1;
          for (const [side, face] of boxFaces.entries()) {
            const [a, b, c] = face.map((i) => corners[i]);
            // Projected winding also handles perspective and edge-on faces.
            if ((b[0] - a[0]) * (c[1] - a[1]) <= (c[0] - a[0]) * (b[1] - a[1])) continue;
            const polygon = new Path2D();
            polygon.moveTo(...a);
            for (const i of face.slice(1)) polygon.lineTo(...corners[i]);
            polygon.closePath();
            path.addPath(polygon);
            ctx.globalAlpha = opacity * (side === 0 ? 0.83 : side % 2 ? 0.6 : 0.4);
            ctx.fillStyle = color;
            ctx.fill(polygon);
          }
          ctx.globalAlpha = Math.sqrt(opacity);
          ctx.lineWidth = selected ? 2 : 1.2;
          ctx.strokeStyle = selected ? (light ? "#142a51" : "white") : color;
          ctx.stroke(path);
          ctx.restore();
          this.objects.push({ type, index, item, path });
          const [px, py] = this.project(x, y, z);
          const rx = Math.max(...corners.map(([cx]) => Math.abs(cx - px)));
          const ry = Math.max(...corners.map(([, cy]) => Math.abs(cy - py)));
          labels.push({ label, px, py, rx, ry, color, item });
          return;
        }
        if (radius <= 0) return;
        if ("na" in shown) drawFiberCone(this, shown, color, geometry?.opacity ?? item.opacity ?? 1);
        const [px, py] = this.project(x, y, z),
          r =
            (radius * this.scale) /
            (1 + this.perspective * (x * this.ray[0] + y * this.ray[1] + (z - d / 2) * this.ray[2]));
        // A circular disk projects to an axis-aligned ellipse for this camera.
        const disk = new Path2D();
        disk.ellipse(px, py, r, type === "spheres" ? r : Math.max(2, r * Math.abs(u)), 0, 0, Math.PI * 2);
        ctx.save();
        ctx.globalAlpha = geometry?.opacity ?? item.opacity ?? 1;
        const glow = ctx.createRadialGradient(px - r * 0.2, py - r * 0.15, 0, px, py, r * 1.1);
        glow.addColorStop(0, type==="spheres" ? "#f5f3ff" : color);
        glow.addColorStop(.38, color);
        glow.addColorStop(1, type==="spheres" ? "#34435c" : color+"88");
        ctx.fillStyle = glow;
        ctx.shadowColor = geometry ? "#00000052" : color;
        ctx.shadowBlur = geometry ? Math.min(12,r*.22) : selected ? 10 : 3;
        ctx.shadowOffsetY=geometry?Math.min(5,r*.1):0;
        ctx.fill(disk);
        if (geometry) ctx.globalAlpha = Math.sqrt(geometry.opacity);
        ctx.lineWidth = selected ? 3 : type === "spheres" && this.field ? 1 : 1.6;
        ctx.strokeStyle = selected ? (light ? "#142a51" : "white") : color;
        ctx.stroke(disk);
        ctx.restore();
        this.objects.push({ type, index, item, path: disk });
        labels.push({ label, px, py, rx: r, ry: type === "spheres" ? r : Math.max(2, r * Math.abs(u)), color, item });
      });
    }
    if ((!this.owner || this.alternate) && this.field && this.tab.panel === "Section" && !this.tab.collapsed && this.tab.section) {
      const axis = this.tab.axis ?? 2,
        other = [0, 1, 2].filter((i) => i !== axis);
      const corners = [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ].map(([u, v]) => {
        const p = [...this.tab.section];
        p[other[0]] = u;
        p[other[1]] = v;
        return this.project(m.width * (p[0] - 0.5), m.width * (p[1] - 0.5), m.depth * p[2]);
      });
      this.path([...corners, corners[0]], "#7bdcff15", "#87def7", 1.4);
    }
    if ((!this.owner || this.alternate) && this.field && this.tab.panel === "Line" && !this.tab.collapsed && this.tab.line) {
      const line = this.tab.line;
      this.path([this.project(...line.slice(0, 3)), this.project(...line.slice(3))], null, "#ffca65", 2);
    }
    if ((!this.owner || this.alternate) && this.field) {
      for (const point of [this.tab.lineStart, this.marker])
        if (point) {
          const [x, y] = this.project(...point);
          ctx.beginPath();
          ctx.arc(x, y, 5, 0, Math.PI * 2);
          ctx.fillStyle = "#ffca65";
          ctx.fill();
          ctx.strokeStyle = "#112033";
          ctx.stroke();
        }
    }
    if (!this.owner && this.tab.view==="system" && this.tab.tool!=="measure") this.drawHandles();
    if(this.field&&plot.showMax&&this.peak){
      const [px,py]=this.project(...this.peak.point);
      ctx.save();
      ctx.fillStyle="#ffab5d";
      ctx.beginPath();ctx.arc(px,py,4,0,2*Math.PI);ctx.fill();
      ctx.restore();
      labels.unshift({px,py,rx:4,ry:4,color:"#ffab5d",
        label:"Max · "+this.peak.value.toPrecision(5)+" "+(this.field.unit??"W/m²")});
    }
    // Reserve room for handles, nearby disks and earlier labels before drawing callouts.
    const occupied = labels.map(({ px, py, rx, ry }) => [px, py, rx, ry]);
    for (const object of this.objects) if (object.handle) occupied.push([object.px,object.py,10,10]);
    for (const { label, px, py, rx, ry, color, item } of labels) {
      if (px < 0 || py < 0 || px > w || py > h) continue;
      const half = Math.max(15, ctx.measureText(label).width / 2 + 7);
      const side = px < w / 2 ? -1 : 1;
      const candidates = [
        [px, py - ry - 19],
        [px + side * (rx + half + 9), py],
        [px - side * (rx + half + 9), py],
        [px, py + ry + 19],
      ];
      for (let offset = 1; offset <= 5; offset++)
        for (const direction of [-1, 1]) candidates.push([px, py + direction * (ry + 19 + offset * 24)]);
      const position = candidates.find(
        ([x, y]) =>
          x >= half + 4 &&
          x + half < w - (this.field ? 72 : 4) &&
          y > 12 &&
          y < h - 33 &&
          !occupied.some(([a, b, dx, dy]) => Math.abs(a - x) < dx + half + 3 && Math.abs(b - y) < dy + 13),
      );
      if (!position && item && item !== this.hovered) continue;
      const [x, y] = position ?? candidates[0];
      occupied.push([x, y, half, 10]);
      const start = x === px ? [px, py + Math.sign(y - py) * ry] : [px + Math.sign(x - px) * rx, py];
      this.path([start, [x, y]], null, color + "bd");
      const badge = new Path2D();
      badge.roundRect(x - half, y - 10, 2 * half, 20, 5);
      ctx.fillStyle = "#101b28";
      ctx.fill(badge);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke(badge);
      ctx.fillStyle = color;
      ctx.fillText(label, x, y + 4);
      if(item)this.objects.find((object) => object.item === item).path.addPath(badge);
    }
    if (!this.owner && this.tab.view==="system" && this.tab.tool==="measure") {
      const points = this.tab.measurePoints ?? [];
      const projected = points.map(point=>this.project(...point));
      ctx.save();
      if (points.length>1) this.path(projected,points.length===3?"#ffbd5024":null,"#ffbd50",2);
      ctx.fillStyle="#ffbd50";
      for (const [x,y] of projected) {
        ctx.beginPath();
        ctx.arc(x,y,5,0,Math.PI*2);
        ctx.fill();
      }
      let text = points.length ? "Select second center" : "Select first center";
      if (points.length>1) {
        const a=points[0].map((n,i)=>n-points[1][i]);
        const length=Math.hypot(...a);
        text=+length.toPrecision(5)+" mm";
        if (points.length===3) {
          const b=points[2].map((n,i)=>n-points[1][i]);
          const dot=a.reduce((sum,n,i)=>sum+n*b[i],0);
          const area=Math.sqrt(Math.max(0,length**2*Math.hypot(...b)**2-dot**2))/2;
          text+="  ·  "+(Math.atan2(2*area,dot)*180/Math.PI).toFixed(1)+"°  ·  "+ +area.toPrecision(5)+" mm²";
        }
      }
      const half=ctx.measureText(text).width/2+12;
      ctx.fillStyle="#101b28";
      ctx.fillRect(w/2-half,14,2*half,28);
      ctx.fillStyle="#ffcf7e";
      ctx.fillText(text,w/2,32);
      ctx.restore();
    }
    ctx.fillStyle = ink;
    if (this.field || this.flux) ctx.fillText(`${m.width} × ${m.width} × ${m.depth} mm`, w / 2, h - 13);
  }
  drawFlux({ w, h, light }) {
    const {region="all",density=ScientificStudio.fieldDefaults.density}=this.tab.fieldPlots.flux;
    const ctx = this.ctx,
      m = this.tab.model;
    const spacing = Math.max(21, Math.min(56, (this.scale * Math.max(m.width, m.depth)) / Number(density)));
    const source = region === "all" ? null : m.sources[Number(region)];
    // Choose one element per spatial bin. In a source band, favor the
    // nearest sampled center to the source's y coordinate at each x and z.
    const bins = new Map();
    const pitch = Math.max(m.width, m.depth) / Number(density);
    for (const sample of this.flux.samples) {
      const [x, y, z] = sample;
      if (source && Math.abs(y - source.y) > Math.max(pitch / 2, m.step / 2)) continue;
      const u = x / pitch,
        v = y / pitch,
        t = z / pitch;
      const i = Math.round(u),
        j = source ? 0 : Math.round(v),
        k = Math.floor(t);
      const score = (u - i) ** 2 + (source ? v - source.y / pitch : v - j) ** 2 + (t - k - 0.5) ** 2;
      const key = `${i},${j},${k}`;
      if (!bins.has(key) || bins.get(key).score > score) bins.set(key, { sample, score });
    }
    const candidates = [];
    for (const { sample } of bins.values()) {
      const [x, y, z, jx, jy, jz] = sample;
      const magnitude = Math.hypot(jx, jy, jz);
      if (!magnitude) continue;
      const [px, py] = this.project(x, y, z);
      if (px < 0 || py < 0 || px > w || py > h) continue;
      const dx = (this.right[0] * jx + this.right[1] * jy) / magnitude;
      const dy = (this.down[0] * jx + this.down[1] * jy + this.down[2] * jz) / magnitude;
      candidates.push({ sample, px, py, dx, dy, magnitude });
    }
    // Keep stronger arrows when overlapping projections would hide the source region.
    this.arrows = [];
    const gap = spacing * (this.tab.fieldPlots.flux.mode === "Streamlines" ? 2.4 : 0.72);
    const plot=this.tab.fieldPlots.flux;
    const colors=ScientificStudio.palettes[plot.palette==="Auto"?"Marine":plot.palette];
    const palette=colors.map(hex=>hex.match(/[a-f0-9]{2}/gi).map(c=>parseInt(c,16)));
    const [low,high]=this.range ?? [0,this.flux.maximum];
    const factor=plot.mapping==="asinh"?Math.max(1e-20,this.flux.maximum/100):undefined;
    const map=v=>factor?Math.asinh(v/factor):v;
    const start=map(low);
    if (!this.owner) this.colorLimits(this.fluxValues,colors,"|J| W/m²",low,high,factor);
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const arrow of candidates.sort((a, b) => b.magnitude - a.magnitude)) {
      const { px, py, dx, dy, magnitude } = arrow;
      if (this.arrows.some((a) => (a.px - px) ** 2 + (a.py - py) ** 2 < gap ** 2)) continue;
      this.arrows.push(arrow);
      const ratio = Math.max(0,(map(magnitude)-start)/Math.max(1e-20,map(high)-start));
      const scaled = Math.min(1, ratio) * (colors.length-1),
        index = Math.min(colors.length-2, Math.floor(scaled));
      const rgb = palette[index].map((c, i) => Math.round(c + (palette[index + 1][i] - c) * (scaled - index)));
      const color = `rgb(${rgb.join(",")})`;
      const length = Math.min(30, spacing * 0.66);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.atan2(dy, dx));
      const projection = Math.hypot(dx, dy);
      if (projection < 0.1) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const half = (length * (0.6 + 0.4 * projection)) / 2;
        const head = half * 0.55;
        const points = [
          [-half, 0],
          [half, 0],
          [half - head, -head * 0.62],
          [half, 0],
          [half - head, head * 0.62],
        ];
        this.path(points, null, light ? "#18243890" : "#07101dcc", 4);
        this.path(points, null, color, 2);
      }
      ctx.restore();
    }
    ctx.restore();
  }
  renderVolume(w,h) {
    const owner=this.owner??this;
    const plot=owner.tab.fieldPlots[owner.tab.view];
    const {view,mapping:mode}=plot;
    const log=mode==="log";
    const m=this.tab.model;
    const colors=ScientificStudio.palettes[this.field.signed?"Balance":plot.palette==="Auto"?"Marine":plot.palette];
    const factor = Math.max(1e-20, Math.abs(this.min), Math.abs(this.max)) / 100;
    const map = (v) => (log ? Math.log(v) : mode === "asinh" ? Math.asinh(v / factor) : v);
    const inverse = (v) => (log ? Math.exp(v) : mode === "asinh" ? Math.sinh(v) * factor : v);
    if(log && this.range && this.range[0]<=0) this.range=null;
    const [low,high] = this.range ?? [this.min,this.max];
    const lower=map(low), upper=map(high);
    if(!plot.normal && (view==="Slice" || view==="Clip")){
      if (!owner.slicePlanes) {
        const shape=owner.field.shape;
        const {width,depth}=owner.tab.model;
        const centers=shape.map(n=>Math.floor(n/2)/(n-1));
        owner.sliceAxis=2;
        owner.slicePlanes=centers;
        ScientificStudio.mountSlices($("slicePlayback"),{
          shape,size:[width,width,depth],
          seek:(axis,index)=>{
            owner.sliceAxis=axis;
            owner.slicePlanes[axis]=index/(shape[axis]-1);
            owner.draw();
          },
        });
      }
    } else if(!this.owner && !(plot.normal&&["Clip","Slice","Volume"].includes(view))) this.stopSlices();
    const axis=owner.sliceAxis??2;
    const size=[m.width,m.width,m.depth];
    const cut=[0,0,0,((owner.slicePlanes?.[axis]??.5)-.5)*size[axis]];
    cut[axis]=1;
    if(plot.normal) {
      const extent=size.reduce((sum,d,i)=>sum+d*Math.abs(plot.normal[i]),0);
      cut.splice(0,4,...plot.normal,extent*((plot.offset??.5)-.5));
      if(!this.owner&&["Clip","Slice","Volume"].includes(view)){
        this.slicePlanes=null;
        ScientificStudio.mountPlaneOffset($("slicePlayback"),{
          span:extent,unit:"mm",minimum:view==="Clip"?1:0,position:plot.offset??.5,
          move:offset=>{plot.offset=offset;this.draw()},
        });
      }
    }
    const level=owner.tab.threshold??inverse((lower+upper)/2);
    const levels=view!=="Isosurface"?[]:plot.nestedLevels?
      [level-(high-low)*.15,level,level+(high-low)*.15]:[level];
    this.gridRenderer??=new owner.GridRenderer(this.volume);
    const config={
      field:this.field,view,camera:this,size,low,high,colors,mapping:mode,factor,
      bounds:plot.bounds,steps:plot.steps,
      signed:this.field.signed,exponent:this.tab.view==="banana"?3:this.field.signed?2.4:1.25,
      planes:owner.slicePlanes,axis:plot.cross?-1:axis,cut,oblique:!!plot.normal,levels,
      transfer:plot.transfer,isolines:view==="Slice" && plot.isolines,
    };
    this.gridPlot=config;
    this.gridRenderer.draw(w,h,config);
    if(plot.showMax){
      if(this.peakField!==this.field){
        const {values,shape:[nx,ny,nz]}=this.field;
        let index=0;
        for(let i=1;i<values.length;i++)if(values[i]>values[index])index=i;
        this.peakField=this.field;
        this.peak={value:values[index],point:[
          (Math.floor(index/(ny*nz))/(nx-1)-.5)*m.width,
          (Math.floor(index/nz)%ny/(ny-1)-.5)*m.width,
          (index%nz)/(nz-1)*m.depth]};
      }
    }
    if(config.isolines&&plot.contourLabels){
      // Locate crossings of the shader's mapped deciles on the frontmost slice.
      const ctx=this.ctx,placed=[];
      ctx.save();ctx.lineWidth=3;ctx.strokeStyle="#111";ctx.fillStyle="#fff";
      for(let y=42;y<h-42&&placed.length<9;y+=23){
        let last;
        for(let x=28;x<w-28;x+=6){
          const p=this.gridRenderer.pick(x,y);
          if(!p){last=null;continue}
          const value=map(sampleGrid(this.field,...p));
          const t=10*(value-lower)/(upper-lower);
          if(last&&Number.isFinite(t)&&Math.hypot(...p.map((v,i)=>v-last.p[i]))<.12){
            const level=Math.ceil(Math.min(t,last.t));
            if(level>0&&level<10&&level<=Math.max(t,last.t)&&t!==last.t){
              const px=x-6*(t-level)/(t-last.t);
              if(!placed.some(q=>q.level===level||Math.hypot((px-q.x)/70,(y-q.y)/22)<1)){
                const text=String(+inverse(lower+(upper-lower)*level/10).toPrecision(3));
                ctx.strokeText(text,px,y);ctx.fillText(text,px,y);
                placed.push({level,x:px,y});
              }
            }
          }
          last={p,t};
        }
      }
      ctx.restore();
    }
    if(this.owner)return;
    const linked=$("linkedSection");
    if(!linked.hidden&&linked.clientWidth&&linked.clientHeight){
      if(!this.linkedRenderer){
        this.linkedRenderer=new owner.GridRenderer(document.createElement("canvas"));
        ScientificStudio.registerPicker(linked,{
          unit:"mm",
          pick:e=>{
            const p=this.linkedRenderer.pick(e.offsetX,e.offsetY);
            if(!p||!this.field)return;
            const value=sampleGrid(this.field,...p);
            if(!Number.isFinite(value))return;
            const {width,depth}=this.tab.model;
            return {point:[(p[0]-.5)*width,(p[1]-.5)*width,p[2]*depth],
              label:value.toPrecision(5)+" "+(this.field.unit??"W/m²")};
          },
          project:([x,y,z])=>this.sectionProject([x,y,z-this.tab.model.depth/2]),
        });
      }
      const normal=cut.slice(0,3);
      const r=Math.hypot(normal[0],normal[1]);
      const right=r<1e-8?[1,0,0]:[normal[1]/r,-normal[0]/r,0];
      const down=right.map((_,i)=>right[(i+1)%3]*normal[(i+2)%3]-right[(i+2)%3]*normal[(i+1)%3]);
      const width=linked.clientWidth,height=linked.clientHeight;
      const span=v=>size.reduce((sum,n,i)=>sum+n*Math.abs(v[i]),0);
      const scale=.9*Math.min(width/span(right),height/span(down));
      this.sectionProject=point=>[right,down].map((basis,i)=>
        (i?height:width)/2+scale*basis.reduce((sum,v,k)=>sum+v*point[k],0));
      this.linkedRenderer.draw(width,height,{...config,axis,oblique:true,
        camera:{right,down,ray:normal,scale,perspective:0,center:[width/2,height/2]}});
      if(linked.width!==width||linked.height!==height){linked.width=width;linked.height=height}
      const ctx=linked.getContext("2d");
      ctx.clearRect(0,0,width,height);
      ctx.drawImage(this.linkedRenderer.gl.canvas,0,0);
    }
    const unit=(this.field.effect?"Δ ":"")+(this.field.unit ?? "W/m²");
    $("isoBox").hidden=view!=="Isosurface";
    if(view==="Isosurface"){
      const valid=upper>lower && Number.isFinite(upper-lower);
      const fraction=valid?(map(Math.max(low,Math.min(high,level)))-lower)/(upper-lower):.5;
      $("isoValue").placeholder=String(+level.toPrecision(6));
      ScientificStudio.mountThreshold($("isoSlider"),{
        value:fraction,disabled:!valid,step:.001,
        change:position=>{
          const value=inverse(lower+position*(upper-lower));
          owner.tab.threshold=value;
          (owner.tab.thresholds??={})[owner.tab.view]=value;
          $("isoValue").value=String(+value.toPrecision(8));
          owner.draw();
        },
      });
    }
    this.colorLimits(this.field.values,colors,unit,low,high,mode==="asinh"?factor:undefined,log);
    this.legend.oncontextmenu=event=>{
      event.preventDefault();
      $("plot-settings").showPopover();
    };
  }
}
