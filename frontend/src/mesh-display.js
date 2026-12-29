// Plotly 6 may supply either arrays or little-endian typed array descriptors.
function meshColumn(values) {
  if (!values.bdata) return values;
  const types = { f8: Float64Array, f4: Float32Array, i1: Int8Array, i2: Int16Array, i4: Int32Array,
    u1: Uint8Array, u2: Uint16Array, u4: Uint32Array };
  const ArrayType = types[values.dtype];
  if (!ArrayType) throw Error("Unknown mesh coordinate format");
  const raw = atob(values.bdata);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new ArrayType(bytes.buffer);
}

// The renderer accepts centered physical XYZ. MomentRT stores depth down from the top in mm.
function meshPositions(trace, depth, edges) {
  const [x, y, z] = ["x", "y", "z"].map(axis => meshColumn(trace[axis]));
  const output = new Float32Array(edges ? 6 * Math.floor((x.length + 1) / 3) : x.length * 3);
  let offset = 0;
  for (let i = 0; i < x.length; i++) {
    if (edges && i % 3 === 2) continue;
    output[offset++] = x[i];
    output[offset++] = y[i];
    output[offset++] = depth / 2 - z[i];
  }
  return output;
}

// The exterior and each material interface have independent wire styles.
// Deduplicate by node ID, including edges shared by adjacent triangles.
function meshShells(figure, model, color, metric) {
  const boundary = figure.data.find(trace => trace.name === "Sample boundary");
  const [a,b,c] = ["i","j","k"].map(key => meshColumn(boundary[key]));
  const exterior = new Uint32Array(3*a.length);
  for (let i=0;i<a.length;i++) {
    exterior[3*i]=a[i];
    exterior[3*i+1]=b[i];
    exterior[3*i+2]=c[i];
  }
  const parts = metric ? [] : figure.layout.meta?.interfaces ?? [];
  const shells = [{indices:exterior, color, opacity:parts.length ? 0.19 : 0.65}];
  for (const part of parts) {
    const item = part.inclusion == null ? null : model.spheres?.[part.inclusion];
    shells.push({indices:meshColumn(part.indices), name:part.name,
      fill:item ? objectColor("spheres",item) : "#51bfac",
      solid:!!item, color:item ? "#261f38" : "#51bfac",opacity:item ? 0.85 : 0.55});
  }
  const positions = meshPositions(boundary,model.depth,false);
  const count = positions.length/3;
  for (const shell of shells) {
    const keys = new Set();
    const ids = shell.indices;
    for(let i=0;i<ids.length;i+=3) {
      for(let j=0;j<3;j++) {
        const u=ids[i+j], v=ids[i+(j+1)%3];
        keys.add(Math.min(u,v)*count+Math.max(u,v));
      }
    }
    const segments = new Float32Array(keys.size*6);
    let offset=0;
    for (const key of keys) {
      const u=Math.floor(key/count)*3, v=(key%count)*3;
      segments.set(positions.subarray(u,u+3),offset);
      segments.set(positions.subarray(v,v+3),offset+3);
      offset+=6;
    }
    shell.segments=segments;
  }
  return {positions,shells};
}

class MeshDisplay {
  poses = new WeakMap();
  close(tab) {
    this.poses.delete(tab);
    if (this.tab !== tab) return;
    this.viewport?.dispose();
    this.rig?.dispose();
    this.floor = [];
    this.tab = this.rig = this.viewport = this.figure = this.wire = this.interior = this.surfaces = this.metric = this.slice = null;
  }

  showFloor(visible) {
    for (const line of this.floor) line.visible = !!visible;
    this.viewport.draw();
  }

  show(api, tab, metric, perspective) {
    const host = $("meshViewport");
    this.capture=api.captureScene;
    const { width, depth } = tab.model;
    const figure = tab.plots.mesh;
    const color = document.documentElement.classList.contains("light") ? "#126697" : "#6bbcff";
    const size = Math.max(width, depth);
    const domain = [width, width, depth];
    if (!this.rig) this.rig = new api.StudioCamera("iso");
    if (this.tab !== tab) {
      if (this.tab) this.poses.set(this.tab, this.rig.pose);
      this.rig.restore("iso", this.poses.get(tab));
      this.tab = tab;
    }
    if (!this.viewport || this.size !== size || this.perspective !== perspective) {
      this.perspective = perspective;
      this.viewport?.dispose();
      this.figure = null;
      this.size = size;
      this.viewport = api.mountViewport(host, { size, perspective, rig: this.rig, label: "Tetrahedral mesh" });
    }
    const view = this.viewport;
    view.orbit.wheelInput=ScientificStudio.wheelInput;
    if (this.figure !== figure || this.metric !== metric) {
      const edges = figure.data.find(trace => trace.name === "Tetrahedral edges");
      const {positions,shells}=meshShells(figure,tab.model,color,metric);
      view.clear();
      this.metric = metric;
      this.slice = null;
      this.floor = ScientificStudio.floorGridLayers(size, depth, document.documentElement.classList.contains("light"))
        .map(layer => view.add(layer, domain));
      if (metric) view.add({type:"surface", points:metric.points, triangles:metric.triangles,
        facecolor:metric.facecolor},domain);
      this.surfaces=[];
      for (const shell of shells) {
        if (shell.fill) {
          const face=view.add({type:"indexed",positions,indices:shell.indices,
            color:shell.fill,opacity:shell.solid ? 1 : 0.09},domain);
          face.material.polygonOffset=true;
          face.material.polygonOffsetFactor=1;
          face.material.polygonOffsetUnits=1;
          this.surfaces.push(face);
        }
        this.surfaces.push(view.add({type:"segments",positions:shell.segments,
          color:shell.color,opacity:shell.opacity},domain));
      }
      this.wire = this.surfaces[0];
      this.interior = view.add({type:"segments",positions:meshPositions(edges,depth,true),color,opacity:0.28},domain);
      this.figure = figure;
    }
    const section = $("meshSection");
    this.interior.visible = !section.hidden;
    this.interior.material.color.set(color);
    for (const surface of this.surfaces) surface.visible=section.hidden;
    $("meshCaption").textContent = (section.hidden ? "Surface mesh" : figure.layout.title.text.split("; ").at(-1)) +
      " · " + width + " × " + width + " × " + depth + " mm";
    const plane = tab.meshPlane ??= {axis:"Z", offset:0};
    $("meshOffset").value = plane.offset;
    const updateSection = () => {
      if (this.slice) {
        view.scene.remove(this.slice);
        view.objects.splice(view.objects.indexOf(this.slice),1);
        this.slice.geometry.dispose();
        this.slice.material.dispose();
        this.slice = null;
      }
      if (section.hidden) return view.clip();
      plane.offset = +$("meshOffset").value;
      const normal = ["X","Y","Z"].map(axis => Number(axis === plane.axis));
      for (const button of section.querySelectorAll("[data-normal]"))
        button.setAttribute("aria-pressed", String(button.dataset.normal === plane.axis));
      const span = normal.reduce((sum, component, axis) => sum + Math.abs(component)*domain[axis], 0);
      const distance = span * plane.offset / 200;
      $("meshDistance").value = +distance.toPrecision(4) + " mm";
      view.clip(normal, distance);
      if (metric) {
        const {nodes,points,bins,colors}=metric;
        const vertices=[], triangles=[], facecolor=[];
        intersectCells(points,nodes,normal,distance,(polygon,index)=>{
          const base=vertices.length;
          vertices.push(...polygon);
          for(let k=2;k<polygon.length;k++) {
            triangles.push([base,base+k-1,base+k]);
            facecolor.push(colors[bins[index]]);
          }
        });
        this.slice = view.add({type:"surface",points:vertices,triangles,facecolor},domain);
        view.draw();
      }
    };
    section.onclick = event => {
      const axis = event.target.dataset.normal;
      if (!axis) return;
      plane.axis = axis;
      updateSection();
    };
    section.oninput = updateSection;
    updateSection();
    this.wire.material.color.set(color);
    this.showFloor(tab.grid);
  }
}
const meshDisplay = new MeshDisplay();

// Match exterior triangles to their owning tetrahedron by sorted node IDs.
// Node limits keep the integer key well inside Number.MAX_SAFE_INTEGER.
function meshFaceKey(a,b,c,count) {
  const low = Math.min(a,b,c), high = Math.max(a,b,c);
  return (low * count + a+b+c-low-high)*count + high;
}

const meshMaps = new WeakMap();
function meshMetricMap(tab) {
  $("meshLegend")?.remove();
  const mode = tab.meshMetric;
  const source = tab.plots.cellData;
  if (!source || !mode || mode === "wire") return null;
  let map = meshMaps.get(source);
  if (!map || map.mode !== mode) {
    const trace = tab.plots.mesh.data.find(t => t.name === "Sample boundary");
    const [x,y,z,a,b,c] = ["x","y","z","i","j","k"].map(key=>meshColumn(trace[key]));
    const points = Array.from(x,(v,i)=>[v,y[i],tab.model.depth/2-z[i]]);
    const nodes = meshColumn(source.nodes);
    const values = meshColumn(source[mode]);
    const max = mode === "size" ? values.reduce((m,v)=>Math.max(m,v),0) : 1;
    const stops = mode === "size" ?
      [[0,"#440154"],[.25,"#3b528b"],[.5,"#21918c"],[.75,"#5ec962"],[1,"#fde725"]] :
      [[0,"#c32f4a"],[.1,"#e87f4c"],[.3,"#f6c875"],[.7,"#47c7b1"],[1,"#2080b0"]];
    const colors = Array.from({length:256},(_,i)=>{
      const t=i/255;
      const j=Math.max(1,stops.findIndex(([u])=>u>=t));
      const [lo,start]=stops[j-1], [hi,end]=stops[j];
      return "#" + [1,3,5].map(k=>{
        const u=parseInt(start.slice(k,k+2),16), v=parseInt(end.slice(k,k+2),16);
        return Math.round(u+(v-u)*(t-lo)/(hi-lo)).toString(16).padStart(2,"0");
      }).join("");
    });
    const triangles = Array.from(a,(v,i)=>[v,b[i],c[i]]);
    const boundary = new Map(triangles.map((face,i)=>[meshFaceKey(...face,x.length),i]));
    const owners = new Int32Array(a.length).fill(-1);
    for(let i=0;i<nodes.length;i+=4) {
      for(let j=0;j<4;j++) {
        const key=meshFaceKey(nodes[i+j],nodes[i+(j+1)%4],nodes[i+(j+2)%4],x.length);
        const face=boundary.get(key);
        if(face!==undefined) owners[face]=i/4;
      }
    }
    if(owners.includes(-1)) throw Error("Boundary triangle has no owning tetrahedron.");
    const bins = Uint8Array.from(values,v=>Math.round(255*Math.min(1,v/max)));
    const facecolor = Array.from(owners,i=>colors[bins[i]]);
    map = {mode, points, nodes, triangles, owners, bins, colors, facecolor, max, stops, values};
    meshMaps.set(source,map);
  }
  const legend = document.createElement("div");
  legend.id="meshLegend";
  const bar=document.createElement("span");
  bar.style.background="linear-gradient(to right,"+map.stops.map(([t,c])=>c+" "+(100*t)+"%").join(",")+")";
  legend.append(mode==="size"?"∛V · mm   0":"Quality   0",bar,String(+map.max.toPrecision(4)));
  $("meshDock").prepend(legend);
  return map;
}

// Both mesh previews and field overlays use the solver's full cell connectivity.
function intersectCells(points,nodes,normal,distance,visit){
  const [nx,ny,nz]=normal;
  const signed=Float64Array.from(points,([x,y,z])=>nx*x+ny*y+nz*z-distance);
  const dominant=normal.map(Math.abs).indexOf(Math.max(...normal.map(Math.abs)));
  const u=(dominant+1)%3,v=(dominant+2)%3;
  for(let i=0;i<nodes.length;i+=4){
    const mask=(signed[nodes[i]]>0)+2*(signed[nodes[i+1]]>0)+4*(signed[nodes[i+2]]>0)+8*(signed[nodes[i+3]]>0);
    if(!mask||mask===15)continue;
    const polygon=[];
    for(let j=0;j<4;j++){
      const a=nodes[i+j];
      if(signed[a]<=0)continue;
      for(let k=0;k<4;k++){
        const b=nodes[i+k];
        if(signed[b]>0)continue;
        if(!signed[b]){
          if(!polygon.includes(points[b]))polygon.push(points[b]);
          continue;
        }
        const t=signed[a]/(signed[a]-signed[b]);
        polygon.push(points[a].map((x,d)=>x+t*(points[b][d]-x)));
      }
    }
    if(polygon.length<3)continue;
    if(polygon.length===4){
      const x=polygon.reduce((sum,p)=>sum+p[u],0)/4,y=polygon.reduce((sum,p)=>sum+p[v],0)/4;
      polygon.sort((a,b)=>Math.atan2(a[v]-y,a[u]-x)-Math.atan2(b[v]-y,b[u]-x));
    }
    visit(polygon,i/4);
  }
}
