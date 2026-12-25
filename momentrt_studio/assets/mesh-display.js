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

class MeshDisplay {
  poses = new WeakMap();
  close(tab) {
    this.poses.delete(tab);
    if (this.tab !== tab) return;
    this.viewport?.dispose();
    this.rig?.dispose();
    this.tab = this.rig = this.viewport = this.figure = this.wire = null;
  }

  show(api, tab) {
    const host = $("meshViewport");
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
    if (!this.viewport || this.size !== size) {
      this.viewport?.dispose();
      this.figure = null;
      this.size = size;
      this.viewport = api.mountViewport(host, { size, rig: this.rig, label: "Tetrahedral mesh" });
    }
    const view = this.viewport;
    if (this.figure !== figure) {
      const edges = figure.data.find(trace => trace.name === "Tetrahedral edges");
      const boundary = figure.data.find(trace => trace.name === "Sample boundary");
      const [a, b, c] = ["i", "j", "k"].map(key => meshColumn(boundary[key]));
      const indices = new Uint32Array(a.length * 3);
      for (let i = 0; i < a.length; i++) {
        indices[3*i] = a[i];
        indices[3*i+1] = b[i];
        indices[3*i+2] = c[i];
      }
      view.clear();
      view.add({ type: "indexed", positions: meshPositions(boundary, depth, false), indices,
        color: "#b0c4de", opacity: 0.07 }, domain);
      this.wire = view.add({ type: "segments", positions: meshPositions(edges, depth, true),
        color, opacity: 0.28 }, domain);
      $("meshCaption").textContent = figure.layout.title.text.split("; ").at(-1) +
        " · " + width + " × " + width + " × " + depth + " mm";
      this.figure = figure;
    }
    const section = $("meshAngle").closest("details");
    const updateSection = () => {
      if (!section.open) return view.clip();
      const angle = +$("meshAngle").value * Math.PI / 180;
      const tilt = +$("meshTilt").value * Math.PI / 180;
      const normal = [Math.cos(angle)*Math.cos(tilt), Math.sin(angle)*Math.cos(tilt), Math.sin(tilt)];
      const span = normal.reduce((sum, component, axis) => sum + Math.abs(component)*domain[axis], 0);
      view.clip(normal, span * +$("meshOffset").value / 200);
    };
    section.oninput = section.ontoggle = updateSection;
    updateSection();
    this.wire.material.color.set(color);
    view.draw();
  }
}
const meshDisplay = new MeshDisplay();
