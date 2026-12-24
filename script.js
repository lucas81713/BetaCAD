
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/* =========================================
   BETACAD - DIMENSIONS
========================================= */

const PITCH = 12.7;
const VERTICAL_PITCH = 6.35;
const BEAM_THICKNESS = 6.35;
const HOLE_DIAMETER = 4.2;
const HOLE_RADIUS = HOLE_DIAMETER / 2;
const SHAFT_SIZE = 3.18;

const $ = id => document.getElementById(id);

const viewport = $("viewport");
const renderer = new THREE.WebGLRenderer({ antialias: true });

let selected = null;
let currentTool = "select";
let activeCategory = "All";
let snapEnabled = true;
let gridVisible = true;
let nextId = 1;
let history = [];
let future = [];
let restoring = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color("#11151b");

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 10000);
camera.position.set(125, 105, 145);

renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(viewport.clientWidth, viewport.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
viewport.prepend(renderer.domElement);

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.07;
orbit.target.set(0, 0, 0);
orbit.maxPolarAngle = Math.PI * 0.49;

scene.add(new THREE.HemisphereLight(0xffffff, 0x343b48, 2));

const mainLight = new THREE.DirectionalLight(0xffffff, 2.2);
mainLight.position.set(120, 200, 120);
mainLight.castShadow = true;
scene.add(mainLight);

const fillLight = new THREE.DirectionalLight(0x789bff, 0.65);
fillLight.position.set(-120, 90, -100);
scene.add(fillLight);

const grid = new THREE.GridHelper(PITCH * 80, 80, 0x71809a, 0x303744);
grid.position.y = 0;
scene.add(grid);

const axes = new THREE.AxesHelper(65);
axes.position.y = 0.15;
scene.add(axes);

const transform = new TransformControls(camera, renderer.domElement);
scene.add(transform);

transform.setMode("translate");
transform.setSpace("world");

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const selectable = [];

const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

transform.addEventListener("dragging-changed", event => {
  orbit.enabled = !event.value;
});

transform.addEventListener("mouseDown", () => {
  recordHistory();
});

transform.addEventListener("objectChange", () => {
  updateInspector();
});

transform.addEventListener("mouseUp", () => {
  if (selected && snapEnabled && currentTool === "translate") {
    snapPart(selected);
  }

  updateInspector();
  updateAssemblyTree();
});

/* =========================================
   PART LIBRARY
========================================= */

const partDefinitions = [
  { name: "1x2 Beam", category: "Structure", type: "beam", width: 1, length: 2, icon: "▬" },
  { name: "1x4 Beam", category: "Structure", type: "beam", width: 1, length: 4, icon: "▬" },
  { name: "1x5 Beam", category: "Structure", type: "beam", width: 1, length: 5, icon: "▬" },
  { name: "1x6 Beam", category: "Structure", type: "beam", width: 1, length: 6, icon: "▬" },
  { name: "1x8 Beam", category: "Structure", type: "beam", width: 1, length: 8, icon: "▬" },
  { name: "1x10 Beam", category: "Structure", type: "beam", width: 1, length: 10, icon: "▬" },
  { name: "1x12 Beam", category: "Structure", type: "beam", width: 1, length: 12, icon: "▬" },

  { name: "2x2 Beam", category: "Structure", type: "beam", width: 2, length: 2, icon: "▰" },
  { name: "2x4 Beam", category: "Structure", type: "beam", width: 2, length: 4, icon: "▰" },
  { name: "2x6 Beam", category: "Structure", type: "beam", width: 2, length: 6, icon: "▰" },
  { name: "2x8 Beam", category: "Structure", type: "beam", width: 2, length: 8, icon: "▰" },

  { name: "3x3 Plate", category: "Structure", type: "plate", width: 3, length: 3, icon: "▦" },
  { name: "4x4 Plate", category: "Structure", type: "plate", width: 4, length: 4, icon: "▦" },
  { name: "4x8 Plate", category: "Structure", type: "plate", width: 4, length: 8, icon: "▦" },

  { name: "Connector Pin", category: "Hardware", type: "pin", icon: "●" },
  { name: "Square Axle", category: "Hardware", type: "axle", length: 4, icon: "╋" },

  { name: "12 Tooth Gear", category: "Motion", type: "gear", teeth: 12, icon: "⚙" },
  { name: "24 Tooth Gear", category: "Motion", type: "gear", teeth: 24, icon: "⚙" },
  { name: "Wheel", category: "Motion", type: "wheel", icon: "◉" },
  { name: "Tire", category: "Motion", type: "tire", icon: "◉" },

  { name: "Smart Motor", category: "Electronics", type: "motor", icon: "▣" },
  { name: "Robot Brain", category: "Electronics", type: "brain", icon: "▤" },
  { name: "Battery", category: "Electronics", type: "battery", icon: "▰" },
  { name: "Distance Sensor", category: "Electronics", type: "sensor", icon: "◈" }
];

function renderLibrary() {
  const query = $("partSearch").value.trim().toLowerCase();

  const filtered = partDefinitions.filter(part => {
    const categoryMatch =
      activeCategory === "All" || part.category === activeCategory;

    return categoryMatch && part.name.toLowerCase().includes(query);
  });

  const list = $("partsList");
  list.innerHTML = "";

  filtered.forEach(part => {
    const button = document.createElement("button");
    button.className = "part-card";
    button.type = "button";
    button.draggable = true;

    button.innerHTML = `
      <div class="part-icon">${part.icon}</div>
      <div class="part-info">
        <strong>${part.name}</strong>
        <span>${part.category} · VEX IQ dimensions</span>
      </div>
    `;

    button.addEventListener("click", () => {
      recordHistory();
      const object = addPart(part);
      selectObject(object);
    });

    button.addEventListener("dragstart", event => {
      event.dataTransfer.setData("text/plain", part.name);
      event.dataTransfer.effectAllowed = "copy";
    });

    list.appendChild(button);
  });

  $("partCount").textContent = partDefinitions.length;
}

$("partSearch").addEventListener("input", renderLibrary);

document.querySelectorAll(".category").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".category").forEach(item => {
      item.classList.remove("active");
    });

    button.classList.add("active");
    activeCategory = button.dataset.category;
    renderLibrary();
  });
});

/* =========================================
   MATERIALS AND SHAPE HELPERS
========================================= */

function material(color = "#d9dce0", roughness = 0.62) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness: 0.015
  });
}

function addHole(shape, x, y, radius = HOLE_RADIUS) {
  const hole = new THREE.Path();
  hole.absarc(x, y, radius, 0, Math.PI * 2, true);
  shape.holes.push(hole);
}

/*
  Capsule shape:
  The ends are actual semicircles, not just rounded
  rectangle corners.
*/
function capsuleShape(width, length) {
  const radius = Math.min(width / 2, length / 2);
  const halfLength = length / 2;
  const straightHalf = Math.max(0, halfLength - radius);

  const shape = new THREE.Shape();

  if (length <= width) {
    // Short, wide beams use a rounded square outline.
    const r = Math.min(width / 2, length / 2);
    const x = width / 2;
    const y = length / 2;

    shape.moveTo(-x + r * 0.35, -y);
    shape.lineTo(x - r * 0.35, -y);
    shape.quadraticCurveTo(x, -y, x, -y + r * 0.35);
    shape.lineTo(x, y - r * 0.35);
    shape.quadraticCurveTo(x, y, x - r * 0.35, y);
    shape.lineTo(-x + r * 0.35, y);
    shape.quadraticCurveTo(-x, y, -x, y - r * 0.35);
    shape.lineTo(-x, -y + r * 0.35);
    shape.quadraticCurveTo(-x, -y, -x + r * 0.35, -y);
    return shape;
  }

  shape.moveTo(-radius, -straightHalf);
  shape.lineTo(-radius, straightHalf);

  // Top semicircle.
  shape.absarc(0, straightHalf, radius, Math.PI, 0, false);

  shape.lineTo(radius, -straightHalf);

  // Bottom semicircle.
  shape.absarc(0, -straightHalf, radius, 0, Math.PI, true);

  shape.closePath();
  return shape;
}

function extrudedShape(shape, thickness, mat) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 48,
    steps: 1
  });

  geometry.translate(0, 0, -thickness / 2);
  geometry.rotateX(-Math.PI / 2);
  geometry.computeVertexNormals();

  const mesh = new THREE.Mesh(geometry, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return mesh;
}

/* =========================================
   SUBTLE MOULDED EDGE TEXTURE
========================================= */

function addHoleRims(group, holePositions) {
  const rimMaterial = material("#b8bec6", 0.72);

  holePositions.forEach(position => {
    // A small rounded moulded ring around each hole.
    // It stays inside the beam's 6.35 mm height.
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(HOLE_RADIUS + 0.12, 0.13, 8, 32),
      rimMaterial
    );

    rim.rotation.x = Math.PI / 2;
    rim.position.set(position.x, 3.02, position.z);
    group.add(rim);
  });
}

function addRaisedEdges(group, width, length) {
  const edgeMaterial = material("#e5e7eb", 0.7);

  // The raised-looking strips are inset into the beam's
  // top surface, so they do not increase its total height.
  const railHeight = 0.24;
  const railWidth = 0.55;
  const railY = 3.175 - railHeight / 2;

  const straightLength = Math.max(1, length - width);

  [-1, 1].forEach(side => {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(railWidth, railHeight, straightLength),
      edgeMaterial
    );

    rail.position.set(
      side * (width / 2 - railWidth / 2 - 0.25),
      railY,
      0
    );

    group.add(rail);
  });

  // Small moulded end ridges follow the rounded ends.
  const endRadius = width / 2;

  if (length > width) {
    [-1, 1].forEach(side => {
      const endRidge = new THREE.Mesh(
        new THREE.TorusGeometry(
          endRadius - 0.45,
          0.16,
          8,
          48,
          Math.PI
        ),
        edgeMaterial
      );

      endRidge.rotation.x = Math.PI / 2;
      endRidge.rotation.z = side === 1 ? 0 : Math.PI;
      endRidge.position.set(
        0,
        3.02,
        side * (length / 2 - endRadius)
      );

      group.add(endRidge);
    });
  }
}

/* =========================================
   STRUCTURAL BEAMS
========================================= */

function makeBeam(definition, mat) {
  const width = definition.width * PITCH;
  const length = definition.length * PITCH;

  const shape = capsuleShape(width, length);
  const holePositions = [];

  if (definition.width === 1) {
    for (let i = 0; i < definition.length; i++) {
      const shapeY = -length / 2 + PITCH / 2 + i * PITCH;

      addHole(shape, 0, shapeY);
      holePositions.push({ x: 0, z: -shapeY });
    }

    // Additional centre hole on even-length 1x beams.
    if (definition.length % 2 === 0) {
      addHole(shape, 0, 0);
      holePositions.push({ x: 0, z: 0 });
    }
  } else {
    // Two outer rows of holes.
    for (let row = 0; row < 2; row++) {
      const x = -width / 2 + PITCH / 2 + row * PITCH;

      for (let i = 0; i < definition.length; i++) {
        const shapeY = -length / 2 + PITCH / 2 + i * PITCH;

        addHole(shape, x, shapeY);
        holePositions.push({ x, z: -shapeY });
      }
    }

    // Offset centre row.
    for (let i = 0; i < definition.length - 1; i++) {
      const shapeY = -length / 2 + PITCH + i * PITCH;

      addHole(shape, 0, shapeY);
      holePositions.push({ x: 0, z: -shapeY });
    }
  }

  const group = new THREE.Group();

  group.add(extrudedShape(shape, BEAM_THICKNESS, mat));
  addHoleRims(group, holePositions);
  addRaisedEdges(group, width, length);

  return group;
}

/* =========================================
   PLATES
========================================= */

function makePlate(definition, mat) {
  const width = definition.width * PITCH;
  const length = definition.length * PITCH;

  const shape = capsuleShape(width, length);
  const holePositions = [];

  for (let row = 0; row < definition.width; row++) {
    const x = -width / 2 + PITCH / 2 + row * PITCH;

    for (let i = 0; i < definition.length; i++) {
      const shapeY = -length / 2 + PITCH / 2 + i * PITCH;

      addHole(shape, x, shapeY);
      holePositions.push({ x, z: -shapeY });
    }
  }

  const group = new THREE.Group();

  group.add(extrudedShape(shape, BEAM_THICKNESS, mat));
  addHoleRims(group, holePositions);
  addRaisedEdges(group, width, length);

  return group;
}

/* =========================================
   HARDWARE
========================================= */

function makePin(mat) {
  const group = new THREE.Group();

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(2.05, 2.05, 12.7, 24),
    mat
  );

  shaft.castShadow = true;
  group.add(shaft);

  const head = new THREE.Mesh(
    new THREE.CylinderGeometry(3.15, 3.15, 2.2, 24),
    mat
  );

  head.position.y = 7.45;
  group.add(head);

  return group;
}

function makeAxle(definition, mat) {
  const length = definition.length * PITCH;
  const group = new THREE.Group();

  const shaft = new THREE.Mesh(
    new THREE.BoxGeometry(SHAFT_SIZE, length, SHAFT_SIZE),
    mat
  );

  shaft.castShadow = true;
  group.add(shaft);

  return group;
}

/* =========================================
   GEARS AND WHEELS
========================================= */

function makeGear(definition, mat) {
  const teeth = definition.teeth;
  const outerRadius = teeth === 12 ? 9 : 17;

  const shape = new THREE.Shape();
  const toothCount = teeth * 4;

  for (let i = 0; i < toothCount; i++) {
    const angle = (i / toothCount) * Math.PI * 2;
    const step = i % 4;

    const radius = step === 0 || step === 1
      ? outerRadius
      : outerRadius * 0.88;

    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;

    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }

  shape.closePath();
  addHole(shape, 0, 0, SHAFT_SIZE / 2);

  const group = new THREE.Group();
  group.add(extrudedShape(shape, 6.35, mat));

  return group;
}

function makeWheel(mat, withTire = false) {
  const group = new THREE.Group();

  const hubMaterial = material("#9ca3ad");
  const darkMaterial = material("#262a30");

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(19, 19, 12.7, 48),
    mat
  );

  rim.rotation.z = Math.PI / 2;
  rim.castShadow = true;
  group.add(rim);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(5.5, 5.5, 14, 32),
    hubMaterial
  );

  hub.rotation.z = Math.PI / 2;
  group.add(hub);

  const hubRing = new THREE.Mesh(
    new THREE.TorusGeometry(7, 1, 8, 32),
    darkMaterial
  );

  hubRing.rotation.y = Math.PI / 2;
  group.add(hubRing);

  if (withTire) {
    const tire = new THREE.Mesh(
      new THREE.TorusGeometry(18, 5, 16, 48),
      darkMaterial
    );

    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    group.add(tire);
  }

  return group;
}

/* =========================================
   ELECTRONICS
========================================= */

function makeBoxPart(width, height, depth, mat) {
  const group = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    mat
  );

  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  return group;
}

function buildPart(definition, color = "#d9dce0") {
  const mat = material(color);

  switch (definition.type) {
    case "beam":
      return makeBeam(definition, mat);
    case "plate":
      return makePlate(definition, mat);
    case "pin":
      return makePin(mat);
    case "axle":
      return makeAxle(definition, mat);
    case "gear":
      return makeGear(definition, mat);
    case "wheel":
      return makeWheel(mat, false);
    case "tire":
      return makeWheel(mat, true);
    case "motor":
      return makeBoxPart(38, 38, 38, mat);
    case "brain":
      return makeBoxPart(58, 25, 48, mat);
    case "battery":
      return makeBoxPart(45, 18, 28, mat);
    case "sensor":
      return makeBoxPart(24, 18, 20, mat);
    default:
      return makeBoxPart(12.7, 6.35, 12.7, mat);
  }
}

/* =========================================
   PART MANAGEMENT
========================================= */

function getPartHeight(definition) {
  if (definition.type === "beam" || definition.type === "plate") {
    return BEAM_THICKNESS;
  }

  return VERTICAL_PITCH;
}

function addPart(definition, position = null, shouldSelect = true) {
  const object = buildPart(definition);

  object.userData.isPartRoot = true;
  object.userData.partName = definition.name;
  object.userData.definition = { ...definition };
  object.userData.partId = nextId++;
  object.userData.imported = false;

  object.position.set(
    position?.x ?? 0,
    position?.y ?? getPartHeight(definition) / 2,
    position?.z ?? 0
  );

  scene.add(object);
  selectable.push(object);

  if (shouldSelect) selectObject(object);

  updateEmptyHint();
  updateAssemblyTree();

  return object;
}

function addImportedObject(object, name) {
  const wrapper = new THREE.Group();
  wrapper.add(object);

  wrapper.userData.isPartRoot = true;
  wrapper.userData.partName = name;
  wrapper.userData.definition = {
    name,
    category: "Imported",
    type: "imported"
  };
  wrapper.userData.partId = nextId++;
  wrapper.userData.imported = true;

  scene.add(wrapper);
  selectable.push(wrapper);

  recordHistory();
  selectObject(wrapper);
  updateEmptyHint();
  updateAssemblyTree();
}

function removePart(object) {
  if (!object) return;

  transform.detach();
  scene.remove(object);

  const index = selectable.indexOf(object);
  if (index !== -1) selectable.splice(index, 1);

  object.traverse(child => {
    if (child.geometry) child.geometry.dispose();
  });

  selected = null;
  updateInspector();
  updateEmptyHint();
  updateAssemblyTree();
  setStatus("Part deleted");
}

function duplicateSelected() {
  if (!selected) return;

  const definition = selected.userData.definition;

  if (!definition || definition.type === "imported") {
    setStatus("This imported model cannot be duplicated here");
    return;
  }

  recordHistory();

  const clone = addPart(definition, {
    x: selected.position.x + PITCH,
    y: selected.position.y,
    z: selected.position.z + PITCH
  });

  clone.rotation.copy(selected.rotation);
  setStatus("Part duplicated");
}

/* =========================================
   SELECTION
========================================= */

function selectObject(object) {
  selected = object || null;

  if (selected && currentTool !== "select") {
    transform.attach(selected);
  } else {
    transform.detach();
  }

  updateInspector();
  updateAssemblyTree();
}

function updateInspector() {
  if (!selected) {
    $("noSelection").hidden = false;
    $("selectionPanel").hidden = true;
    return;
  }

  $("noSelection").hidden = true;
  $("selectionPanel").hidden = false;

  $("partName").value = selected.userData.partName || "Part";

  $("posX").value = selected.position.x.toFixed(2);
  $("posY").value = selected.position.y.toFixed(2);
  $("posZ").value = selected.position.z.toFixed(2);

  $("rotX").value = THREE.MathUtils.radToDeg(selected.rotation.x).toFixed(1);
  $("rotY").value = THREE.MathUtils.radToDeg(selected.rotation.y).toFixed(1);
  $("rotZ").value = THREE.MathUtils.radToDeg(selected.rotation.z).toFixed(1);

  $("scaleX").value = selected.scale.x.toFixed(2);
  $("scaleY").value = selected.scale.y.toFixed(2);
  $("scaleZ").value = selected.scale.z.toFixed(2);

  const mesh = selected.children.find(child => child.isMesh);

  if (mesh?.material?.color) {
    $("partColor").value = `#${mesh.material.color.getHexString()}`;
  }
}

function setObjectColor(object, color) {
  object.traverse(child => {
    if (!child.isMesh) return;

    const materials = Array.isArray(child.material)
      ? child.material.map(item => item.clone())
      : child.material.clone();

    if (Array.isArray(materials)) {
      materials.forEach(item => item.color.set(color));
    } else {
      materials.color.set(color);
    }

    child.material = materials;
  });
}

$("applyBtn").addEventListener("click", () => {
  if (!selected) return;

  recordHistory();

  selected.userData.partName = $("partName").value;

  selected.position.set(
    Number($("posX").value) || 0,
    Number($("posY").value) || 0,
    Number($("posZ").value) || 0
  );

  selected.rotation.set(
    THREE.MathUtils.degToRad(Number($("rotX").value) || 0),
    THREE.MathUtils.degToRad(Number($("rotY").value) || 0),
    THREE.MathUtils.degToRad(Number($("rotZ").value) || 0)
  );

  selected.scale.set(
    Math.max(0.1, Number($("scaleX").value) || 1),
    Math.max(0.1, Number($("scaleY").value) || 1),
    Math.max(0.1, Number($("scaleZ").value) || 1)
  );

  setObjectColor(selected, $("partColor").value);
  updateInspector();
  updateAssemblyTree();
  setStatus("Properties applied");
});

/* =========================================
   ACCURATE VERTICAL AND HORIZONTAL SNAPPING
========================================= */

function snapPart(object) {
  // Horizontal hole-grid spacing.
  object.position.x =
    Math.round(object.position.x / PITCH) * PITCH;

  object.position.z =
    Math.round(object.position.z / PITCH) * PITCH;

  /*
    Find the actual lowest point of the model.

    This is important: snapping the object's centre
    alone can create gaps when models have different
    origins or slightly different geometry.
  */
  object.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(object);
  const bottomOffset = bounds.min.y - object.position.y;

  const currentBottom = object.position.y + bottomOffset;
  const snappedBottom =
    Math.round(currentBottom / VERTICAL_PITCH) * VERTICAL_PITCH;

  object.position.y = snappedBottom - bottomOffset;
}

function snapAllParts() {
  selectable.forEach(snapPart);
}

$("snapBtn").addEventListener("click", () => {
  snapEnabled = !snapEnabled;
  $("snapBtn").classList.toggle("active", snapEnabled);

  if (snapEnabled) {
    snapAllParts();
    setStatus("12.7 mm horizontal / 6.35 mm vertical snapping");
  } else {
    setStatus("Snapping disabled");
  }

  updateInspector();
});

/* =========================================
   TOOL MODES
========================================= */

function setTool(tool) {
  currentTool = tool;

  document.querySelectorAll("[data-tool]").forEach(button => {
    button.classList.toggle("active", button.dataset.tool === tool);
  });

  if (tool === "select") {
    transform.detach();
    orbit.enabled = true;
  } else {
    transform.setMode(tool === "translate" ? "translate" : tool);

    if (selected) transform.attach(selected);
  }

  setStatus(`${tool} tool selected`);
}

document.querySelectorAll("[data-tool]").forEach(button => {
  button.addEventListener("click", () => {
    setTool(button.dataset.tool);
  });
});

$("gridBtn").addEventListener("click", () => {
  gridVisible = !gridVisible;
  grid.visible = gridVisible;
  axes.visible = gridVisible;
  $("gridBtn").classList.toggle("active", gridVisible);
});

$("duplicateBtn").addEventListener("click", duplicateSelected);

$("deleteBtn").addEventListener("click", () => {
  if (!selected) return;

  recordHistory();
  removePart(selected);
});

/* =========================================
   VIEWPORT SELECTION
========================================= */

function updatePointer(event) {
  const rect = renderer.domElement.getBoundingClientRect();

  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
}

function onPointerDown(event) {
  if (event.button !== 0) return;

  updatePointer(event);
  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(selectable, true);

  if (!hits.length) {
    selectObject(null);
    return;
  }

  let root = hits[0].object;

  while (root && !root.userData.isPartRoot) {
    root = root.parent;
  }

  if (root?.userData.isPartRoot) {
    selectObject(root);
  }
}

renderer.domElement.addEventListener("pointerdown", onPointerDown);

/* =========================================
   DRAG AND DROP
========================================= */

viewport.addEventListener("dragover", event => {
  event.preventDefault();
  event.dataTransfer.dropEffect = "copy";
});

viewport.addEventListener("drop", event => {
  event.preventDefault();

  const name = event.dataTransfer.getData("text/plain");
  const definition = partDefinitions.find(part => part.name === name);

  if (!definition) return;

  updatePointer(event);
  raycaster.setFromCamera(pointer, camera);

  const point = new THREE.Vector3();

  if (!raycaster.ray.intersectPlane(floorPlane, point)) return;

  recordHistory();

  const object = addPart(definition, {
    x: point.x,
    y: getPartHeight(definition) / 2,
    z: point.z
  });

  if (snapEnabled) snapPart(object);

  selectObject(object);
  setStatus(`${definition.name} added`);
});

/* =========================================
   ASSEMBLY TREE
========================================= */

function updateAssemblyTree() {
  const tree = $("assemblyTree");
  tree.innerHTML = "";

  $("treeCount").textContent = `${selectable.length} PARTS`;

  if (!selectable.length) {
    tree.innerHTML = '<div class="tree-empty">Your assembly will appear here.</div>';
    return;
  }

  selectable.forEach(object => {
    const row = document.createElement("div");
    row.className = "tree-item";

    if (object === selected) row.classList.add("selected");

    const icon = document.createElement("span");
    icon.textContent = "◇";

    const name = document.createElement("span");
    name.textContent = object.userData.partName || "Part";

    const deleteButton = document.createElement("button");
    deleteButton.textContent = "×";

    row.append(icon, name, deleteButton);

    row.addEventListener("click", () => selectObject(object));

    deleteButton.addEventListener("click", event => {
      event.stopPropagation();
      recordHistory();
      removePart(object);
    });

    tree.appendChild(row);
  });
}

function updateEmptyHint() {
  $("emptyHint").hidden = selectable.length > 0;
}

/* =========================================
   IMPORT STL / GLB / GLTF
========================================= */

const stlLoader = new STLLoader();
const gltfLoader = new GLTFLoader();

$("modelFile").addEventListener("change", async event => {
  for (const file of [...event.target.files]) {
    const extension = file.name.split(".").pop().toLowerCase();

    try {
      if (extension === "stl") {
        const geometry = stlLoader.parse(await file.arrayBuffer());
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();

        const center = new THREE.Vector3();
        geometry.boundingBox.getCenter(center);
        geometry.translate(-center.x, -center.y, -center.z);

        const mesh = new THREE.Mesh(
          geometry,
          material("#d9dce0")
        );

        addImportedObject(mesh, file.name);
      }

      if (extension === "glb" || extension === "gltf") {
        const url = URL.createObjectURL(file);

        gltfLoader.load(
          url,
          gltf => {
            addImportedObject(gltf.scene, file.name);
            URL.revokeObjectURL(url);
          },
          undefined,
          error => {
            console.error(error);
            setStatus(`Could not load ${file.name}`);
            URL.revokeObjectURL(url);
          }
        );
      }
    } catch (error) {
      console.error(error);
      setStatus(`Import failed: ${file.name}`);
    }
  }

  event.target.value = "";
});

/* =========================================
   SAVE / LOAD
========================================= */

function serializeProject() {
  return {
    version: 4,
    projectName: $("projectName").value,
    pitch: PITCH,
    verticalPitch: VERTICAL_PITCH,

    parts: selectable
      .filter(object => !object.userData.imported)
      .map(object => ({
        definition: object.userData.definition,
        name: object.userData.partName,
        position: object.position.toArray(),
        rotation: object.rotation.toArray(),
        scale: object.scale.toArray(),
        color: getObjectColor(object)
      }))
  };
}

function getObjectColor(object) {
  const mesh = object.children.find(child => child.isMesh);

  if (!mesh?.material?.color) return "#d9dce0";

  return `#${mesh.material.color.getHexString()}`;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  link.click();

  URL.revokeObjectURL(url);
}

$("saveBtn").addEventListener("click", () => {
  const data = serializeProject();

  downloadBlob(
    new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json"
    }),
    `${$("projectName").value || "BetaCAD"}.json`
  );

  setStatus("Project saved");
});

$("loadBtn").addEventListener("click", () => {
  $("projectFile").click();
});

$("projectFile").addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;

  try {
    const data = JSON.parse(await file.text());
    restoreProject(data);
    setStatus("Project opened");
  } catch (error) {
    console.error(error);
    setStatus("Could not open project");
  }

  event.target.value = "";
});

function restoreProject(data) {
  restoring = true;

  transform.detach();

  [...selectable].forEach(object => scene.remove(object));

  selectable.length = 0;
  selected = null;
  nextId = 1;

  $("projectName").value = data.projectName || "Untitled Robot";

  (data.parts || []).forEach(saved => {
    if (!saved.definition) return;

    const object = addPart(saved.definition, {
      x: saved.position?.[0] ?? 0,
      y: saved.position?.[1] ?? 0,
      z: saved.position?.[2] ?? 0
    }, false);

    object.rotation.fromArray(saved.rotation || [0, 0, 0]);
    object.scale.fromArray(saved.scale || [1, 1, 1]);
    object.userData.partName = saved.name || saved.definition.name;

    setObjectColor(object, saved.color || "#d9dce0");
  });

  restoring = false;

  selectObject(null);
  updateEmptyHint();
  updateAssemblyTree();
}

/* =========================================
   UNDO / REDO
========================================= */

function recordHistory() {
  if (restoring) return;

  history.push(JSON.stringify(serializeProject()));

  if (history.length > 40) history.shift();

  future = [];
}

function undo() {
  if (!history.length) return;

  future.push(JSON.stringify(serializeProject()));
  restoreProject(JSON.parse(history.pop()));
  setStatus("Undo");
}

function redo() {
  if (!future.length) return;

  history.push(JSON.stringify(serializeProject()));
  restoreProject(JSON.parse(future.pop()));
  setStatus("Redo");
}

$("undoBtn").addEventListener("click", undo);
$("redoBtn").addEventListener("click", redo);

/* =========================================
   STL EXPORT
========================================= */

$("exportBtn").addEventListener("click", () => {
  if (!selectable.length) {
    setStatus("Add parts before exporting");
    return;
  }

  scene.updateMatrixWorld(true);

  const exporter = new STLExporter();
  const output = exporter.parse(scene, { binary: true });

  downloadBlob(
    new Blob([output], { type: "application/octet-stream" }),
    `${$("projectName").value || "BetaCAD"}.stl`
  );

  setStatus("STL exported");
});

/* =========================================
   KEYBOARD SHORTCUTS
========================================= */

window.addEventListener("keydown", event => {
  const tag = document.activeElement?.tagName;

  if (tag === "INPUT" || tag === "TEXTAREA") return;

  if (event.key.toLowerCase() === "q") setTool("select");
  if (event.key.toLowerCase() === "w") setTool("translate");
  if (event.key.toLowerCase() === "e") setTool("rotate");
  if (event.key.toLowerCase() === "r") setTool("scale");

  if (event.key === "Delete" || event.key === "Backspace") {
    if (selected) {
      recordHistory();
      removePart(selected);
    }
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "d") {
    event.preventDefault();
    duplicateSelected();
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    undo();
  }
});

/* =========================================
   STATUS / RENDER
========================================= */

function setStatus(message) {
  $("statusText").textContent = message;
}

function resizeRenderer() {
  const width = viewport.clientWidth;
  const height = viewport.clientHeight;

  if (!width || !height) return;

  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}

window.addEventListener("resize", resizeRenderer);

function animate() {
  requestAnimationFrame(animate);
  orbit.update();
  renderer.render(scene, camera);
}

/* =========================================
   STARTUP
========================================= */

renderLibrary();
updateEmptyHint();
updateAssemblyTree();
updateInspector();
resizeRenderer();
animate();

setStatus("Ready · 12.7 mm pitch · 6.35 mm vertical pitch");

console.log("BetaCAD loaded");
console.log("Horizontal pitch:", PITCH, "mm");
console.log("Vertical pitch:", VERTICAL_PITCH, "mm");
console.log("Beam thickness:", BEAM_THICKNESS, "mm");
console.log("Hole diameter:", HOLE_DIAMETER, "mm");
