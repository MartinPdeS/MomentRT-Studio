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
    this.flowTools = document.getElementById("flowTools");
    this.region = document.getElementById("region");
    this.density = document.getElementById("density");
    this.owner = owner;
    if (owner) {
      this.legend = document.createElement("div");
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
    this.flowTools.oninput = () => {
      this.flowHint =
        $("flowMode").value === "Streamlines"
          ? "Approximate streamlines from sampled flux · Arrows indicate direction"
          : "Arrows show projected direction · Color shows strength";
      this.probe.textContent = this.flowHint;
      this.draw();
    };
    $("colorTools").oninput = () => this.draw();
    this.reset();
    new ResizeObserver(() => this.draw()).observe(container);
    this.canvas.ondblclick = (e) => {
      if (this.tab.tool === "measure") return;
      const hit = this.hit(e);
      if (!hit?.item) return this.reset();
      this.focusPoint = [hit.item.x, hit.item.y, hit.item.z ?? 0];
      this.fitFront = false;
      this.zoom = 2;
      this.draw();
    };
    this.canvas.oncontextmenu = (e) => {
      const hit = this.hit(e);
      if (!hit?.item) return;
      e.preventDefault();
      const hidden = this.field || this.flux ? overlayState(this.tab).hidden : this.tab.hidden;
      hidden.add(hit.type + hit.index);
      render();
      this.draw();
    };
    this.canvas.onpointerleave = () => {
      this.probe.textContent = this.flux ? this.flowHint : "";
      if (!this.hovered) return;
      this.hovered = null;
      this.draw();
    };
    this.canvas.onpointerdown = (e) => {
      cancelAnimationFrame(this.animation);
      const fromPeer = e.target !== this.canvas;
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
      if (!drag) {
        const hit = this.hit(e);
        this.canvas.style.cursor = this.tab.drawLine ? "crosshair" : hit ? "move" : "grab";
        if (this.hovered !== hit?.item) {
          this.hovered = hit?.item;
          this.draw();
        }
        if (hit?.item && !this.tab.drawLine) {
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
        this.el = Math.max(0, Math.min(Math.PI / 2, drag.el + (e.offsetY - y) * 0.008));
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
      this.zoom = Math.min(4, Math.max(0.4, this.zoom * Math.exp(-e.deltaY * 0.001)));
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
    cube.replaceChildren();
    for(const [i,name] of ["right","back","top"].entries()){
      const dx=this.right[i]*(i===2?-1:1),dy=this.down[i]*(i===2?-1:1);
      const color=["#f47d82","#45c6a9","#64abf5"][i];
      cube.insertAdjacentHTML("beforeend",`<g data-view="${name}"><path stroke="${color}" stroke-width="2" d="M42 42l${dx*26} ${dy*26}"/><text x="${42+dx*37}" y="${46+dy*37}" style="fill:${color}">${"XYZ"[i]}</text></g>`);
    }
    cube.onclick=e=>this.reset(e.target.closest("g")?.dataset.view??"iso");
  }
  drawHandles() {
    const tab = this.tab,
      m = tab.model,
      part = tab.group === "Sample" ? tab.samplePart : null,
      type = part?.type ?? tab.selection,
      index = part?.index ?? tab.index;
    const item = m[type]?.[index];
    if (!item || this.field || this.flux || tab.hidden.has(type + index)) return;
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
      const color = ["#ff737d", "#4adead", "#7cb8ff", "#f9cb73"][i];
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
  drawMesh(opacity) {
    const plots = this.tab.plots;
    if (!plots.edgePoints) {
      const trace = plots.mesh?.data.find((item) => item.name?.toLowerCase().includes("edge"));
      if (!trace) return;
      plots.edgePoints = ["x", "y", "z"].map(axis => meshColumn(trace[axis]));
    }
    const [x, y, z] = plots.edgePoints;
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < x.length - 1; i += 3) {
      if (!Number.isFinite(x[i]) || !Number.isFinite(x[i + 1])) continue;
      ctx.moveTo(...this.project(x[i], y[i], z[i]));
      ctx.lineTo(...this.project(x[i + 1], y[i + 1], z[i + 1]));
    }
    ctx.globalAlpha = opacity;
    ctx.strokeStyle = "#65abdf";
    ctx.lineWidth = 0.55;
    ctx.stroke();
    ctx.restore();
  }
  drawStreams() {
    const flux = this.flux,
      m = this.tab.model;
    // Integrate directions from nearby sampled FEM vectors, never extrapolate past the sample.
    if (flux.paths?.density !== this.density.value || flux.paths?.region !== this.region.value) {
      const step = Math.min(m.width, m.depth) / 50;
      const lines = [];
      for (const [index, s] of m.sources.entries()) {
        if (this.region.value !== "all" && index !== +this.region.value) continue;
        for (let i = 0; i < +this.density.value; i++) {
          let point = [s.x + ((2 * i) / (+this.density.value - 1) - 1) * s.radius, s.y, 0.01];
          const line = [];
          for (let k = 0; k < 110; k++) {
            const [x, y, z] = point;
            if (Math.max(Math.abs(x), Math.abs(y)) > m.width / 2 || z < 0 || z > m.depth) break;
            line.push(point);
            const vector = [0, 0, 0];
            const radius = Math.max(m.step, Math.max(m.width, m.depth) / 10);
            for (const a of flux.samples) {
              const d = (a[0] - x) ** 2 + (a[1] - y) ** 2 + (a[2] - z) ** 2;
              if (d > radius ** 2) continue;
              for (let j = 0; j < 3; j++) vector[j] += a[3 + j] / (d + step ** 2);
            }
            const norm = Math.hypot(...vector);
            if (!norm) break;
            point = point.map((v, j) => v + (step * vector[j]) / norm);
            if (k > 4 && Math.hypot(...point.map((v, j) => v - line[k - 4][j])) < step) break;
          }
          lines.push(line);
        }
      }
      flux.paths = { lines, density: this.density.value, region: this.region.value };
    }
    for (const line of flux.paths.lines) {
      const points = line.map((p) => this.project(...p));
      this.path(points, null, "#61ddd8cf", 1.6);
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
    const xy = this.plane(e, 0);
    if (!xy) {
      this.probe.textContent = "Use 3D or Top to probe the sample";
      return;
    }
    const [x, y] = xy;
    if (Math.max(Math.abs(x), Math.abs(y)) > m.width / 2) {
      this.probe.textContent = "";
      return;
    }
    if (!grid) {
      this.probe.textContent = `x ${x.toFixed(2)} · y ${y.toFixed(2)} mm`;
      return;
    }
    const [nx, ny, nz] = grid.shape;
    const i = Math.round((x / m.width + 0.5) * (nx - 1)),
      j = Math.round((y / m.width + 0.5) * (ny - 1));
    this.probe.textContent = `${grid.interpolated ? "Interpolated" : "Node"} (${((i / (nx - 1) - 0.5) * m.width).toFixed(2)}, ${((j / (ny - 1) - 0.5) * m.width).toFixed(2)}, 0.00) mm · ${grid.values[(i * ny + j) * nz].toPrecision(4)} ${grid.unit ?? "W/m²"}`;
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
  show(tab, field) {
    if (this.tab !== tab) {
      cancelAnimationFrame(this.animation);
      if (this.tab) this.tab.camera = {az:this.az,el:this.el,zoom:this.zoom,fitFront:this.fitFront,focusPoint:this.focusPoint};
      Object.assign(this,tab.camera ?? {az:Math.PI/4,el:.56,zoom:1,fitFront:false,focusPoint:null});
    }
    this.legend.oncontextmenu = null;
    this.range = null;
    this.stopSlices();
    this.flux = tab.view === "flux" ? tab.result.flux : null;
    this.flowTools.hidden = !this.flux;
    if (this.flux && this.lastFlux !== this.flux) {
      this.lastFlux = this.flux;
      this.region.length = 1;
      tab.model.sources.forEach((source, index) =>
        this.region.add(new Option("Near S" + (index + 1) + " · y = " + source.y + " mm", String(index))),
      );
    }
    this.tab = tab;
    this.marker = null;
    this.fieldView = tab.view;
    this.field = field;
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
      const log = $("colorScale").querySelector('[value="log"]');
      log.disabled = this.min <= 0 || field.nodalMinimum <= 0 || this.peer?.field?.nodalMinimum <= 0;
      const mode = $("colorScale");
      if (log.disabled && mode.value === "log") mode.value = "asinh";
      mode.title = log.disabled ? "Log unavailable for nonpositive values" : "Color scale";
    }
    this.probe.textContent = "";
    if (this.flux) {
      this.flowHint =
        $("flowMode").value === "Streamlines"
          ? "Approximate streamlines from sampled flux · Arrows indicate direction"
          : "Arrows show projected direction · Color shows strength";
      this.probe.textContent = this.flowHint;
      this.legend.hidden = false;
      this.fluxValues = this.flux.samples.map(([, , , x,y,z])=>Math.hypot(x,y,z));
    }
    this.draw();
  }
  stopSlices() {
    if (!this.slicePlanes) return;
    this.slicePlanes = null;
    ScientificStudio.mountSlices($("slicePlayback"), null);
  }
  colorLimits(values,colors,unit,low,high,scaleFactor,log=false) {
    ScientificStudio.mountScale(this.legend, {
      values,colors,unit,low,high,scaleFactor,log,logFloor:0,manual:!!this.range,
      reference:this.peer?.field?.values,
      reset:()=>{this.range=null;this.draw()},
      set:([a,b])=>{
        if(this.field?.signed){
          const radius=Math.abs(a!==low?a:b);
          if(!radius)return;
          this.range=[-radius,radius];
        } else this.range=[a,b];
        this.draw();
      },
    });
  }
  draw() {
    const w = this.container.clientWidth,
      h = this.container.clientHeight;
    if (!this.tab || w < 60 || h < 60 || this.container.hidden) return;
    const m = this.tab.model,
      d = m.depth,
      a = m.width / 2,
      ctx = this.ctx;
    this.ratio = Math.min(devicePixelRatio, 2);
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
    const baseScale = Math.min((w - 48) / (2.85 * a), (h - 54) / Math.hypot(2.83 * a, d));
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
    this.perspective = (this.owner ?? this).perspectiveEnabled ? 1 / (2.4 * Math.hypot(m.width, d)) : 0;
    const focus = (this.owner ?? this).focusPoint;
    if (focus) {
      const [x, y] = this.project(...focus);
      this.center = [w - x, h - y];
    }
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
    const geometry = this.field || this.flux ? overlayState(this.tab) : null;
    const layers = sampleLayers(m);
    if (geometry) {
      const visible = layers.filter((layer) => !geometry.hidden.has(layer.id));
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
      if (this.tab.frame !== false) this.path(bottom, "#5599cc08", wire);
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
      if (this.tab.frame !== false) {
        top.forEach((p, i) => this.path([p, bottom[i]], null, wire));
        this.path(top, "#5899ff06", wire, 1.4);
      }
    }
    if (geometry && !geometry.hidden.has("mesh")) this.drawMesh(geometry.opacity);
    if (this.flux) this.drawFlux({ w, h, light });
    if (this.flux && $("flowMode").value === "Streamlines") this.drawStreams();
    this.objects = [];
    const labels = [];
    for (const type of ["spheres", "sources", "detectors"]) {
      const ordered=m[type].map((item,index)=>({item,index}));
      if (type==="spheres") {
        const depth = ({item})=>item.x*this.ray[0]+item.y*this.ray[1]+item.z*this.ray[2];
        ordered.sort((a,b)=>depth(b)-depth(a));
      }
      ordered.forEach(({item,index}) => {
        if ((geometry?.hidden ?? this.tab.hidden).has(type + index)) return;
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
        disk.ellipse(px, py, r, type === "spheres" ? r : Math.max(2, r * u), 0, 0, Math.PI * 2);
        ctx.save();
        ctx.globalAlpha = geometry?.opacity ?? item.opacity ?? 1;
        const glow = ctx.createRadialGradient(px - r * 0.2, py - r * 0.15, 0, px, py, r * 1.1);
        glow.addColorStop(0, type==="spheres" ? "#f5f3ff" : color);
        glow.addColorStop(.38, color);
        glow.addColorStop(1, type==="spheres" ? "#34435c" : color+"88");
        ctx.fillStyle = glow;
        ctx.shadowColor = color;
        ctx.shadowBlur = geometry ? 0 : selected ? 10 : 3;
        ctx.fill(disk);
        if (geometry) ctx.globalAlpha = Math.sqrt(geometry.opacity);
        ctx.lineWidth = selected ? 3 : type === "spheres" && this.field ? 1 : 1.6;
        ctx.strokeStyle = selected ? (light ? "#142a51" : "white") : color;
        ctx.stroke(disk);
        ctx.restore();
        this.objects.push({ type, index, item, path: disk });
        labels.push({ label, px, py, rx: r, ry: type === "spheres" ? r : Math.max(2, r * u), color, item });
      });
    }
    if (!this.owner && this.field && this.tab.panel === "Section" && !this.tab.collapsed && this.tab.section) {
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
    if (!this.owner && this.field && this.tab.panel === "Line" && !this.tab.collapsed && this.tab.line) {
      const line = this.tab.line;
      this.path([this.project(...line.slice(0, 3)), this.project(...line.slice(3))], null, "#ffca65", 2);
    }
    if (!this.owner && this.field) {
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
      if (!position && item !== this.hovered) continue;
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
      this.objects.find((object) => object.item === item).path.addPath(badge);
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
    const ctx = this.ctx,
      m = this.tab.model;
    const spacing = Math.max(21, Math.min(56, (this.scale * Math.max(m.width, m.depth)) / Number(this.density.value)));
    const source = this.region.value === "all" ? null : m.sources[Number(this.region.value)];
    // Choose one element per spatial bin. In a source band, favor the
    // nearest sampled center to the source's y coordinate at each x and z.
    const bins = new Map();
    const pitch = Math.max(m.width, m.depth) / Number(this.density.value);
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
    const gap = spacing * ($("flowMode").value === "Streamlines" ? 2.4 : 0.72);
    const palette = [
      [108, 139, 227],
      [48, 177, 251],
      [18, 209, 194],
      [255, 140, 41],
      [255, 250, 191],
    ];
    const [low,high]=this.range ?? [0,this.flux.maximum];
    const factor=Math.max(1e-20,this.flux.maximum/100);
    const start=Math.asinh(low/factor);
    this.colorLimits(this.fluxValues,palette.map(rgb=>"rgb("+rgb.join(",")+")"),"|J| W/m²",low,high,factor);
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const arrow of candidates.sort((a, b) => b.magnitude - a.magnitude)) {
      const { px, py, dx, dy, magnitude } = arrow;
      if (this.arrows.some((a) => (a.px - px) ** 2 + (a.py - py) ** 2 < gap ** 2)) continue;
      this.arrows.push(arrow);
      const ratio = Math.max(0,(Math.asinh(magnitude/factor)-start)/Math.max(1e-20,Math.asinh(high/factor)-start));
      const scaled = Math.min(1, ratio) * 4,
        index = Math.min(3, Math.floor(scaled));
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
  initVolume() {
    const gl = this.volume.getContext("webgl2", { alpha: true, premultipliedAlpha: true });
    if (!gl?.getExtension("OES_texture_float_linear"))
      throw Error("GPU volume rendering requires WebGL 2 with floating-point filtering.");
    const program = gl.createProgram();
    for (const [type, src] of [
      [
        gl.VERTEX_SHADER,
        `#version 300 es
 void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}`,
      ],
      [
        gl.FRAGMENT_SHADER,
        `#version 300 es
 precision highp float;
 uniform highp sampler3D field;
 uniform vec3 rightAxis,downAxis,ray,size;
 uniform vec2 screen,limits;uniform float perspectiveFactor;
 uniform float scale;
 uniform vec3 planes;
 uniform int sliceAxis;
 uniform bool logarithmic,compress,diverging,banana,slices;
 uniform int surfaceCount;
 uniform float levels[8],factor;
 uniform vec3 colors[5];
 float mapped(float value){
 if(logarithmic)return log(max(value,1.e-37));
 if(compress)return asinh(value/factor);
 return value;
 }
 out vec4 pixel;
 vec3 palette(float f){
 float t=clamp(f,0.,1.)*4.;int i=min(3,int(t));return mix(colors[i],colors[i+1],t-float(i));}
 void main(){
 vec2 uv=(gl_FragCoord.xy-screen*.5)/scale;
 vec3 origin=(uv.x*rightAxis-uv.y*downAxis)/size+.5;
 vec3 direction=(ray+perspectiveFactor*(uv.x*rightAxis-uv.y*downAxis))/size;
 vec3 inv=1./mix(direction,vec3(1.e-8),lessThan(abs(direction),vec3(1.e-8)));
 vec3 a=-origin*inv,b=(1.-origin)*inv;
 vec3 near=min(a,b),far=max(a,b);
 float start=max(max(near.x,near.y),near.z),end=min(min(far.x,far.y),far.z);
 if(end<=start)discard;
 vec3 nodes=vec3(textureSize(field,0));
 float low=mapped(limits.x),span=max(1.e-20,mapped(limits.y)-low);
 // The display grid is stored z-fastest. Intersect the actual central
 // sample planes, including the upper middle sample for even dimensions.
 if(slices){

   float hit=end;
   bool visible=false;
   for(int axis=0;axis<3;axis++){
     if(sliceAxis>=0 && axis!=sliceAxis)continue;
     if(abs(direction[axis])<1.e-8)continue;
     float t=(planes[axis]-origin[axis])/direction[axis];
     if(t>=start && t<=hit){hit=t;visible=true;}
   }
   if(!visible)discard;
   vec3 p=origin+direction*hit;
   float value=texture(field,(p.zyx*(nodes-1.)+.5)/nodes).r;
   pixel=vec4(palette((mapped(value)-low)/span),1.);
   return;
 }
 float stepSize=(end-start)/112.;
 vec4 sum=vec4(0.);
 float previous=0.;
 for(int i=0;i<=112;i++){
   if(surfaceCount==0 && i==112)break;
   vec3 p=origin+direction*(start+(float(i)+(surfaceCount==0?.5:0.))*stepSize);
   vec3 q=(p.zyx*(nodes-1.)+.5)/nodes;
   float value=texture(field,q).r;
   float f=clamp((mapped(value)-low)/span,0.,1.);
   if(surfaceCount>0){
     if(i>0 && value!=previous){
       // Composite crossed levels front to back even when one ray step
       // spans several levels near a concentrated source.
       for(int j=0;j<8;j++){
         if(j>=surfaceCount)break;
         float level=levels[value>previous?j:surfaceCount-1-j];
         float u=(level-previous)/(value-previous);
         if(u>1. || u<0. || (u==0. && i>1))continue;
         vec3 point=p-direction*((1.-u)*stepSize);
         vec3 coord=(point.zyx*(nodes-1.)+.5)/nodes;
         vec3 d=1./nodes;
         vec3 gradient=vec3(
           texture(field,coord+vec3(d.x,0,0)).r-texture(field,coord-vec3(d.x,0,0)).r,
           texture(field,coord+vec3(0,d.y,0)).r-texture(field,coord-vec3(0,d.y,0)).r,
           texture(field,coord+vec3(0,0,d.z)).r-texture(field,coord-vec3(0,0,d.z)).r);
         vec3 normal=gradient.zyx*(nodes.zyx-1.)/size;
         float shade=.48+.52*abs(dot(normal/max(length(normal),1.e-20),normalize(ray+vec3(.3,-.4,.15))));
         float alpha=surfaceCount==1?1.:.28;
         sum+=(1.-sum.a)*alpha*vec4(palette((mapped(level)-low)/span)*shade,1.);
       }
     }
     if(sum.a>.995)break;
     previous=value;
     continue;
   }
 float strength=diverging?abs(2.*f-1.):max(0.,f);
 if(diverging && limits.y==0.)strength=0.;
 vec3 color=palette(f);


 // Fixed volume extinction per sample diagonal, independent of geometry opacity.
 float alpha=1.-exp(-16.*stepSize/length(size)*(banana?pow(strength,3.):(diverging?pow(strength,2.4):.018+pow(strength,1.25))));
 sum+=(1.-sum.a)*alpha*vec4(color,1.);
 if(sum.a>.995)break;
 }
 pixel=sum;
 }`,
      ],
    ]) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(program, sh);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindTexture(gl.TEXTURE_3D, gl.createTexture());
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R])
      gl.texParameteri(gl.TEXTURE_3D, key, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    this.gl = gl;
    this.program = program;
  }
  renderVolume(w, h) {
    if (!this.gl) this.initVolume();
    const gl = this.gl,
      loc = (key) => gl.getUniformLocation(this.program, key),
      m = this.tab.model;
    w = Math.round(w);
    h = Math.round(h);
    if (this.volume.width !== w || this.volume.height !== h) {
      this.volume.width = w;
      this.volume.height = h;
    }
    gl.viewport(0, 0, w, h);
    if (this.loaded !== this.field) {
      const [nx, ny, nz] = this.field.shape;
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.R32F, nz, ny, nx, 0, gl.RED, gl.FLOAT, new Float32Array(this.field.values));
      this.loaded = this.field;
    }
    const mode = $("colorScale").value;
    const log = mode === "log";
    gl.uniform1i(loc("compress"), mode === "asinh");
    gl.uniform1i(loc("logarithmic"), log);
    gl.uniform1i(loc("diverging"), !!this.field.signed);
    gl.uniform1i(loc("banana"), this.tab.view === "banana");
    gl.uniform1f(loc("perspectiveFactor"), this.perspective);
    gl.uniform1f(loc("scale"), this.scale);
    gl.uniform2f(loc("screen"), 2 * this.center[0], 2 * (h - this.center[1]));
    const palettes = {
      Marine: ["1c1f69", "1f73d6", "12d1c2", "ff8c29", "fffabf"],
      Viridis: ["440154", "3b528b", "21918c", "5ec962", "fde725"],
      Inferno: ["000004", "57106e", "bc3754", "f98e09", "fcffa4"],
      Turbo: ["30123b", "28bbec", "a4fc3c", "fb8022", "7a0403"],
      Coolwarm: ["3b4cc0", "8db0fe", "dddcdc", "f4987a", "b40426"],
    };
    const stops = this.field.signed ? ["2bcaff", "2189c1", "262838", "ff821a", "fffabf"] : palettes[$("palette").value];
    $("palette").disabled = !!this.field.signed;
    const factor = Math.max(1e-20, Math.abs(this.min), Math.abs(this.max)) / 100;
    const map = (v) => (log ? Math.log(v) : mode === "asinh" ? Math.asinh(v / factor) : v);
    const inverse = (v) => (log ? Math.exp(v) : mode === "asinh" ? Math.sinh(v) * factor : v);
    if(log && this.range && this.range[0]<=0) this.range=null;
    const [low,high] = this.range ?? [this.min,this.max];
    const lower=map(low), upper=map(high);
    const settings = this.owner?.tab ?? this.tab;
    const view = settings.view === "solve" ? settings.model.view : "volume";
    const count = view === "isosurfaces" ? 8 : view === "volume" && settings.iso ? 1 : 0;
    gl.uniform1i(loc("slices"), view === "slices");
    if (view === "slices") {
      const owner=this.owner ?? this;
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
      gl.uniform1i(loc("sliceAxis"),$("threePlanes").checked?-1:owner.sliceAxis);
      gl.uniform3fv(loc("planes"),owner.slicePlanes);
    } else if(!this.owner) this.stopSlices();
    gl.uniform1i(loc("surfaceCount"), count);
    if (count) {
      const levels = Array.from({length: count}, (_, i) =>
        inverse(lower + (upper - lower) * (i + 1) / (count + 1)));
      if (count === 1 && settings.threshold != null) levels[0] = settings.threshold;
      gl.uniform1fv(loc("levels[0]"), levels);
    }
    gl.uniform3fv(
      loc("colors[0]"),
      stops.flatMap((s) => s.match(/../g).map((c) => parseInt(c, 16) / 255)),
    );
    gl.uniform2f(loc("limits"), inverse(lower), inverse(upper));
    gl.uniform1f(loc("factor"), factor);

    gl.uniform3f(loc("size"), m.width, m.width, m.depth);
    for (const [key, val] of Object.entries({
      rightAxis: this.right,
      downAxis: this.down,
      ray: this.ray,
    }))
      gl.uniform3fv(loc(key), val);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (this.owner) return;
    const unit=(this.field.effect?"Δ ":"")+(this.field.unit ?? "W/m²");
    this.colorLimits(this.field.values,stops.map(hex=>"#"+hex),unit,low,high,mode==="asinh"?factor:undefined,log);
    this.legend.oncontextmenu = (e) => {
      e.preventDefault();
      commandMenu([
        ...Array.from($("palette").options, (o) => [
          "Palette · " + o.text,
          () => {
            $("palette").value = o.value;
            this.draw();
          },
        ]).filter(() => !this.field.signed),
        ...Array.from($("colorScale").options)
          .filter((o) => !o.disabled)
          .map((o) => [
            "Scale · " + o.text,
            () => {
              $("colorScale").value = o.value;
              this.draw();
            },
          ]),
      ]);
    };
  }
}
