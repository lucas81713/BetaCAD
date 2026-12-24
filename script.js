
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { OrbitControls } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/TransformControls.js";
import { STLExporter } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/exporters/STLExporter.js";
import { STLLoader } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/STLLoader.js";
import { GLTFLoader } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js";

/* =========================================
   BETACAD — TEAM 839B
   VEX IQ DIMENSIONED WORKSPACE
========================================= */

const PITCH = 12.7;
const THICKNESS = 6.35;
const HOLE_DIAMETER = 4.2;
const SHAFT_SIZE = 3.18;
const VERTICAL_SNAP = 6.35;

const $ = id => document.getElementById(id);

const viewport = $("viewport");
const renderer = new THREE.WebGLRenderer({ antialias: true });

renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(viewport.clientWidth, viewport.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
viewport.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color("#11151b");

const camera = new THREE.PerspectiveCamera(
  45,
  viewport.clientWidth / viewport.clientHeight,
  0.1,
  10000
);

camera.position.set(240, 190, 260);

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.07;
orbit.target.set(0, 10, 0);

scene.add(new THREE.HemisphereLight(0xffffff, 0x343b48, 2));

const mainLight = new THREE.DirectionalLight(0xffffff, 2.3);
mainLight.position.set(150, 250, 120);
mainLight.castShadow = true;
scene.add(mainLight);

const fillLight = new THREE.DirectionalLight(0x789bff, 0.7);
fillLight.position.set(-150, 100, -100);
scene.add(fillLight);

const grid = new THREE.GridHelper(1270, 100, 0x71809a, 0x303744);
scene.add(grid);

const axes = new THREE.AxesHelper(70);
axes.position.y = 0.2;
scene.add(axes);

/* =========================================
   TRANSFORM CONTROLS
========================================= */

const transform = new TransformControls(camera, renderer.domElement);

// Use the control itself as the scene helper for this version.
scene.add(transform);

transform.setMode("translate");
transform.setSpace("world");
transform.setTranslationSnap(null);
transform.setRotationSnap(THREE.MathUtils.degToRad(15));
transform.setScaleSnap(0.1);

transform.addEventListener("dragging-changed", event => {
  orbit.enabled = !event.value;
  if (event.value) recordHistory();
});

transform.addEventListener("objectChange", () => {
  if (selected && snapEnabled && currentTool === "translate") {
    snapPosition(selected);
  }
  updateInspector();
});

transform.addEventListener("mouseUp", () => {
  updateInspector();
  updateTree();
});

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const floorPlane = new THREE.Plane(
  new THREE.Vector3(0, 1, 0),
  0
);

let selected = null;
let currentTool = "select";
let activeCategory = "All";
let snapEnabled = true;
let nextId = 1;

const selectable = [];
let history = [];
let future = [];
let restoring = false;

/* =========================================
   PART LIBRARY
========================================= */

const partDefinitions = [
  { name: "1x2 Beam", category: "Structure", type: "beam", width: 1, length: 2, icon: "▬" },
  { name: "1x4 Beam", category: "Structure", type: "beam", width: 1, length: 4, icon: "▬" },
  { name: "1x6 Beam", category: "Structure", type: "beam", width: 1, length: 6, icon: "▬" },
  { name: "1x8 Beam", category: "Structure", type: "beam", width: 1, length: 8, icon: "▬" },
  { name: "1x10 Beam", category: "Structure", type: "beam", width: 1, length: 10, icon: "▬" },
  { name: "1x12 Beam", category: "Structure", type: "beam", width: 1, length: 12, icon: "▬" },
  { name: "2x2 Beam", category: "Structure", type: "beam", width: 2, length: 2, icon: "▰" },
  { name: "2x4 Beam", category: "Structure", type: "beam", width: 2, length: 4, icon: "▰" },
  { name: "2x6 Beam", category: "Structure", type: "beam", width: 2, length: 6, icon: "▰" },
  { name: "2x8 Beam", category: "Structure", type: "beam", width: 2, length: 8, icon: "▰" },
  { name: "2x4 Plate", category: "Structure", type: "plate", width: 2, length: 4, icon: "▰" },
  { name: "4x4 Plate", category: "Structure", type: "plate", width: 4, length: 4, icon: "▰" },
  { name: "4x6 Plate", category: "Structure", type: "plate", width: 4, length: 6, icon: "▰" },
  { name: "4x8 Plate", category: "Structure", type: "plate", width: 4, length: 8, icon: "▰" },
  { name: "Pin", category: "Hardware", type: "pin", icon: "●" },
  { name: "Axle", category: "Hardware", type: "axle", length: 4, icon: "╋" },
  { name: "2x2 Gear", category: "Motion", type: "gear", teeth: 12, icon: "⚙" },
  { name: "3x3 Gear", category: "Motion", type: "gear", teeth: 24, icon: "⚙" },
  { name: "Wheel", category: "Motion", type: "wheel", icon: "◉" },
  { name: "Tire", category: "Motion", type: "tire", icon: "◉" },
  { name: "Smart Motor", category: "Electronics", type: "motor", icon: "▣" },
  { name: "Robot Brain", category: "Electronics", type: "brain", icon: "▤" },
  { name: "Battery", category: "Electronics", type: "battery", icon: "▰" },
  { name: "Distance Sensor", category: "Electronics", type: "sensor", icon: "◈" }
];

function renderLibrary() {
  const query = $("partSearch").value.toLowerCase().trim();

  const filtered = partDefinitions.filter(part => {
    const categoryMatch =
      activeCategory === "All" || part.category === activeCategory;

    return categoryMatch && part.name.toLowerCase().includes(query);
  });

  $("partsList").innerHTML = "";

  filtered.forEach(part => {
    const button = document.createElement("button");
    button.className = "part-card";
    button.draggable = true;

    button.innerHTML = `
      <div class="part-icon">${part.icon}</div>
      <div class="part-info">
        <strong>${part.name}</strong>
        <span>${part.category} · ${part.type}</span>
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

    $("partsList").appendChild(button);
  });

  $("partCount").textContent = partDefinitions.length;
}

$("partSearch").addEventListener("input", renderLibrary);

document.querySelectorAll(".category").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".category").forEach(item =>
      item.classList.remove("active")
    );

    button.classList.add("active");
    activeCategory = button.dataset.category;
    renderLibrary();
  });
});

/* =========================================
   MATERIALS
========================================= */

function material(color = "#d2d6dc", roughness = 0.68) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness: 0.05
  });
}

const DARK_DETAIL = "#89919d";
const GROOVE_COLOR = "#9ca4af";

function addBox(group, width, height, depth, x, y, z, color) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    material(color)
  );

  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function addCylinder(group, radius, height, x, y, z, color, segments = 32) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, height, segments),
    material(color)
  );

  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

/* =========================================
   STRUCTURAL PART GEOMETRY
========================================= */

function roundedShape(width, length, radius = 2.5) {
  const shape = new THREE.Shape();

  const x = -width / 2;
  const y = -length / 2;

  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + length - radius);
  shape.quadraticCurveTo(
    x + width, y + length,
    x + width - radius, y + length
  );
  shape.lineTo(x + radius, y + length);
  shape.quadraticCurveTo(x, y + length, x, y + length - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);

  return shape;
}

function addRoundHole(shape, x, y, radius = HOLE_DIAMETER / 2) {
  const hole = new THREE.Path();
  hole.absarc(x, y, radius, 0, Math.PI * 2, true);
  shape.holes.push(hole);
}

function addSquareHole(shape, x, y, size = SHAFT_SIZE) {
  const hole = new THREE.Path();
  const h = size / 2;

  hole.moveTo(x - h, y - h);
  hole.lineTo(x + h, y - h);
  hole.lineTo(x + h, y + h);
  hole.lineTo(x - h, y + h);
  hole.closePath();

  shape.holes.push(hole);
}

function extrudeStructuralShape(shape, color = "#d2d6dc") {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: THICKNESS,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.25,
    bevelThickness: 0.25,
    curveSegments: 32
  });

  geometry.translate(0, 0, -THICKNESS / 2);
  geometry.rotateX(-Math.PI / 2);
  geometry.computeVertexNormals();

  const mesh = new THREE.Mesh(geometry, material(color));
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return mesh;
}

function addHoleRims(group, positions, color = DARK_DETAIL) {
  positions.forEach(({ x, z }) => {
    // Thin rings on both faces. The center remains completely open.
    for (const side of [-1, 1]) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(
          HOLE_DIAMETER / 2 + 0.35,
          0.22,
          6,
          32
        ),
        material(color)
      );

      ring.rotation.x = Math.PI / 2;
      ring.position.set(x, side * (THICKNESS / 2 + 0.05), z);
      group.add(ring);
    }
  });
}

function makeBeam(definition) {
  const width = definition.width * PITCH;
  const length = definition.length * PITCH;

  const shape = roundedShape(width, length);
  const holePositions = [];

  // Main rows of mounting holes.
  const rows = definition.width === 1
    ? [0]
    : [-PITCH / 2, PITCH / 2];

  rows.forEach(x => {
    for (let i = 0; i < definition.length; i++) {
      const z = -length / 2 + PITCH / 2 + i * PITCH;
      addRoundHole(shape, x, z);
      holePositions.push({ x, z });
    }
  });

  // VEX 1x beams in these lengths have an extra centre hole.
  if (definition.width === 1 && definition.length % 2 === 0) {
    addRoundHole(shape, 0, 0);
    holePositions.push({ x: 0, z: 0 });
  }

  // 2x beams have a third, offset centre row.
  if (definition.width === 2) {
    for (let i = 0; i < definition.length; i++) {
      const z = -length / 2 + i * PITCH;
      addRoundHole(shape, 0, z);
      holePositions.push({ x: 0, z });
    }
  }

  const group = new THREE.Group();
  group.add(extrudeStructuralShape(shape));
  addHoleRims(group, holePositions);

  // Subtle molded ribs along the two faces.
  for (const side of [-1, 1]) {
    addBox(
      group,
      Math.max(1, width - 3),
      0.35,
      0.45,
      0,
      side * (THICKNESS / 2 + 0.08),
      -length / 2 + 1,
      GROOVE_COLOR
    );

    addBox(
      group,
      Math.max(1, width - 3),
      0.35,
      0.45,
      0,
      side * (THICKNESS / 2 + 0.08),
      length / 2 - 1,
      GROOVE_COLOR
    );
  }

  return group;
}

function makePlate(definition) {
  const width = definition.width * PITCH;
  const length = definition.length * PITCH;

  const shape = roundedShape(width, length, 2.5);
  const holePositions = [];

  for (let xIndex = 0; xIndex < definition.width; xIndex++) {
    for (let zIndex = 0; zIndex < definition.length; zIndex++) {
      const x = -width / 2 + PITCH / 2 + xIndex * PITCH;
      const z = -length / 2 + PITCH / 2 + zIndex * PITCH;

      addRoundHole(shape, x, z);
      holePositions.push({ x, z });
    }
  }

  const group = new THREE.Group();
  group.add(extrudeStructuralShape(shape, "#c9cfd8"));
  addHoleRims(group, holePositions, "#929ba8");

  // Reinforcement ribs along the underside.
  for (let xIndex = 0; xIndex < definition.width; xIndex++) {
    const x = -width / 2 + PITCH / 2 + xIndex * PITCH;

    addBox(
      group,
      1.2,
      1.0,
      length - 5,
      x,
      -THICKNESS / 2 - 0.45,
      0,
      "#aeb6c1"
    );
  }

  return group;
}

/* =========================================
   HARDWARE
========================================= */

function makePin() {
  const group = new THREE.Group();

  // Pin body.
  addCylinder(group, 2.05, 12.7, 0, 0, 0, "#4c596a");

  // Retaining collar.
  addCylinder(group, 3.8, 2.0, 0, 7.0, 0, "#8994a3");

  // Head.
  addCylinder(group, 4.2, 2.0, 0, 8.8, 0, "#aeb6c2");

  // Small molded grooves.
  for (let y of [-4, -1, 2]) {
    addCylinder(group, 2.2, 0.45, 0, y, 0, "#303b4a");
  }

  return group;
}

function makeAxle(definition) {
  const length = definition.length * PITCH;
  const group = new THREE.Group();

  addBox(group, SHAFT_SIZE, length, SHAFT_SIZE, 0, 0, 0, "#b7bec9");

  // Slightly enlarged end caps.
  addBox(group, 4.0, 1.0, 4.0, 0, length / 2, 0, "#8993a1");
  addBox(group, 4.0, 1.0, 4.0, 0, -length / 2, 0, "#8993a1");

  return group;
}

/* =========================================
   GEARS
========================================= */

function makeGear(definition) {
  const teeth = definition.teeth;
  const radius = teeth * 1.12;

  const shape = new THREE.Shape();

  for (let i = 0; i < teeth * 4; i++) {
    const angle = i / (teeth * 4) * Math.PI * 2;
    const tooth = i % 4 === 1 || i % 4 === 2;
    const r = tooth ? radius : radius * 0.9;

    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;

    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }

  shape.closePath();

  // Square shaft opening.
  addSquareHole(shape, 0, 0);

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 6.35,
    bevelEnabled: false,
    curveSegments: 24
  });

  geometry.translate(0, 0, -3.175);
  geometry.rotateX(-Math.PI / 2);

  const group = new THREE.Group();
  const mesh = new THREE.Mesh(geometry, material("#d2d6dc"));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  // Raised central hub.
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(7.2, 7.2, 8, 32),
    material("#929ba8")
  );

  hub.rotation.z = Math.PI / 2;
  group.add(hub);

  return group;
}

/* =========================================
   WHEELS
========================================= */

function makeWheel(isTire = false) {
  const group = new THREE.Group();

  const radius = 25.4;
  const width = 15;

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 48),
    material(isTire ? "#292d32" : "#c5ccd5")
  );

  rim.rotation.z = Math.PI / 2;
  rim.castShadow = true;
  rim.receiveShadow = true;
  group.add(rim);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(9, 9, width + 2, 32),
    material("#8d97a5")
  );

  hub.rotation.z = Math.PI / 2;
  group.add(hub);

  // Square axle socket.
  const socket = new THREE.Mesh(
    new THREE.BoxGeometry(width + 2, SHAFT_SIZE, SHAFT_SIZE),
    material("#343d4a")
  );

  group.add(socket);

  if (isTire) {
    // Tread rings around the circumference.
    for (let i = 0; i < 18; i++) {
      const angle = i / 18 * Math.PI * 2;

      const tread = new THREE.Mesh(
        new THREE.BoxGeometry(18, 2.2, 3),
        material("#41464d")
      );

      tread.position.set(
        0,
        Math.sin(angle) * (radius + 0.3),
        Math.cos(angle) * (radius + 0.3)
      );

      tread.rotation.x = -angle;
      group.add(tread);
    }
  } else {
    // Molded spokes on the wheel face.
    for (let i = 0; i < 8; i++) {
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 27, 3),
        material("#9da7b5")
      );

      spoke.position.set(0, 0, 0);
      spoke.rotation.x = i * Math.PI / 8;
      group.add(spoke);
    }
  }

  return group;
}

/* =========================================
   ELECTRONICS
========================================= */

function makeMotor() {
  const group = new THREE.Group();

  // Approximate outer motor dimensions:
  // 56.9 x 50.8 x 25.4 mm.
  addBox(group, 56.9, 25.4, 50.8, 0, 0, 0, "#515d6d");

  // Motor casing seams.
  addBox(group, 56.9, 1.0, 1.0, 0, 9, 24.8, "#788494");
  addBox(group, 56.9, 1.0, 1.0, 0, -9, 24.8, "#788494");

  // Output housing.
  addCylinder(group, 11, 8, 0, 0, 29.0, "#9ca6b3");

  // Square output socket.
  addBox(group, SHAFT_SIZE, 10, SHAFT_SIZE, 0, 0, 37, "#303944");

  // Mounting holes.
  for (const x of [-19.05, 19.05]) {
    addCylinder(group, 2.1, 2, x, 13, 12, "#252d37");
  }

  // Smart port.
  addBox(group, 11, 7, 8, 20, -3, -26, "#252c35");
  addBox(group, 7, 2, 2, 20, 1, -30, "#d1b62c");

  return group;
}

function makeBrain() {
  const group = new THREE.Group();

  addBox(group, 65, 25, 48, 0, 0, 0, "#343e4d");

  // Screen.
  addBox(group, 28, 2, 18, 0, 13.5, 0, "#a5c9dc");
  addBox(group, 24, 0.8, 14, 0, 14.6, 0, "#263f51");

  // Buttons.
  for (let i = 0; i < 3; i++) {
    addCylinder(group, 2.4, 1.4, -15 + i * 15, 13.5, 14, "#d7dce4");
  }

  // Smart ports along the sides.
  for (let i = 0; i < 6; i++) {
    addBox(group, 4, 6, 4, -27 + i * 10.8, -3, 25, "#171e28");
  }

  // Top indicator.
  addBox(group, 8, 1.5, 4, 0, 13.2, -17, "#f5d52a");

  return group;
}

function makeBattery() {
  const group = new THREE.Group();

  addBox(group, 48, 20, 30, 0, 0, 0, "#444e5d");

  // Battery casing details.
  addBox(group, 40, 1, 24, 0, 10.5, 0, "#6f7b8b");
  addBox(group, 12, 2, 7, 0, 12, 0, "#f5d52a");

  // Connector.
  addBox(group, 12, 5, 8, 0, 0, -19, "#222a35");

  return group;
}

function makeSensor() {
  const group = new THREE.Group();

  addBox(group, 30, 22, 24, 0, 0, 0, "#414d5c");

  // Sensor lens.
  const lens = new THREE.Mesh(
    new THREE.CylinderGeometry(7, 7, 3, 32),
    material("#64aaff", 0.2)
  );

  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, 0, 13);
  group.add(lens);

  // Small indicator.
  addCylinder(group, 2, 2, 10, 8, 13, "#f5d52a");

  return group;
}

/* =========================================
   PART FACTORY
========================================= */

function makePart(definition) {
  switch (definition.type) {
    case "beam":
      return makeBeam(definition);
    case "plate":
      return makePlate(definition);
    case "pin":
      return makePin();
    case "axle":
      return makeAxle(definition);
    case "gear":
      return makeGear(definition);
    case "wheel":
      return makeWheel(false);
    case "tire":
      return makeWheel(true);
    case "motor":
      return makeMotor();
    case "brain":
      return makeBrain();
    case "battery":
      return makeBattery();
    case "sensor":
      return makeSensor();
    default:
      return new THREE.Group();
  }
}

/* =========================================
   GRID SNAPPING
========================================= */

function getBaseHeight(object) {
  const type = object.userData.definition?.type;

  if (type === "beam" || type === "plate") {
    return THICKNESS / 2;
  }

  return 0;
}

function snapPosition(object) {
  // Horizontal mounting points:
  object.position.x =
    Math.round(object.position.x / PITCH) * PITCH;

  object.position.z =
    Math.round(object.position.z / PITCH) * PITCH;

  // Vertical mounting levels:
  const base = getBaseHeight(object);

  object.position.y =
    base +
    Math.round((object.position.y - base) / VERTICAL_SNAP) *
    VERTICAL_SNAP;
}

function snapAllParts() {
  selectable.forEach(snapPosition);
}

/* =========================================
   PART MANAGEMENT
========================================= */

function addPart(definition, position = null) {
  const object = makePart(definition);

  object.userData.isPartRoot = true;
  object.userData.partId = nextId++;
  object.userData.partName = definition.name;
  object.userData.definition = { ...definition };
  object.userData.imported = false;

  object.position.set(
    position?.x ?? 0,
    position?.y ?? getBaseHeight({ userData: { definition } }) + 0,
    position?.z ?? 0
  );

  if (snapEnabled) snapPosition(object);

  scene.add(object);
  selectable.push(object);

  updateTree();
  updateEmptyHint();

  return object;
}

function removePart(object) {
  if (!object) return;

  transform.detach();
  scene.remove(object);

  const index = selectable.indexOf(object);
  if (index >= 0) selectable.splice(index, 1);

  selected = null;

  updateInspector();
  updateTree();
  updateEmptyHint();
  setStatus("Part deleted");
}

function duplicateSelected() {
  if (!selected) return;

  const definition = selected.userData.definition;

  if (!definition || definition.type === "imported") {
    setStatus("Imported model duplication is not available yet");
    return;
  }

  recordHistory();

  const copy = addPart(definition, {
    x: selected.position.x + PITCH,
    y: selected.position.y,
    z: selected.position.z + PITCH
  });

  copy.rotation.copy(selected.rotation);
  selectObject(copy);

  setStatus("Part duplicated");
}

/* =========================================
   SELECTION
========================================= */

function selectObject(object) {
  selected = object || null;

  if (!selected || currentTool === "select") {
    transform.detach();
  } else {
    transform.attach(selected);
    transform.setMode(currentTool);
  }

  $("noSelection").hidden = !!selected;
  $("selectionPanel").hidden = !selected;

  updateInspector();
  updateTree();
  updateEmptyHint();

  setStatus(
    selected
      ? `Selected ${selected.userData.partName}`
      : "Ready · No part selected"
  );
}

function getObjectColor(object) {
  let result = "#d2d6dc";

  object.traverse(child => {
    if (child.isMesh && child.material?.color) {
      result = "#" + child.material.color.getHexString();
    }
  });

  return result;
}

function setObjectColor(object, color) {
  object.traverse(child => {
    if (!child.isMesh || !child.material) return;

    const clone = child.material.clone();
    clone.color.set(color);
    child.material = clone;
  });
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

  const values = {
    posX: selected.position.x,
    posY: selected.position.y,
    posZ: selected.position.z,
    rotX: THREE.MathUtils.radToDeg(selected.rotation.x),
    rotY: THREE.MathUtils.radToDeg(selected.rotation.y),
    rotZ: THREE.MathUtils.radToDeg(selected.rotation.z),
    scaleX: selected.scale.x,
    scaleY: selected.scale.y,
    scaleZ: selected.scale.z
  };

  Object.entries(values).forEach(([id, value]) => {
    $(id).value = Number(value.toFixed(2));
  });

  $("partColor").value = getObjectColor(selected);
}

$("applyBtn").addEventListener("click", () => {
  if (!selected) return;

  recordHistory();

  selected.userData.partName = $("partName").value || "Unnamed part";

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

  if (snapEnabled) snapPosition(selected);

  setObjectColor(selected, $("partColor").value);

  updateInspector();
  updateTree();
  setStatus("Part properties applied");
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
  } else {
    transform.setMode(tool);

    if (selected) {
      transform.attach(selected);
    }
  }

  setStatus(`${tool} tool selected`);
}

document.querySelectorAll("[data-tool]").forEach(button => {
  button.addEventListener("click", () => setTool(button.dataset.tool));
});

/* =========================================
   GRID AND SNAP BUTTONS
========================================= */

$("gridBtn").addEventListener("click", event => {
  grid.visible = !grid.visible;
  axes.visible = grid.visible;
  event.currentTarget.classList.toggle("active", grid.visible);
});

$("snapBtn").addEventListener("click", event => {
  snapEnabled = !snapEnabled;
  event.currentTarget.classList.toggle("active", snapEnabled);

  if (snapEnabled) {
    snapAllParts();
    setStatus("Snap enabled · X/Z 12.7 mm · Y 6.35 mm");
  } else {
    setStatus("Snap disabled");
  }

  updateInspector();
});

/* =========================================
   DRAGGING PARTS FROM THE LIBRARY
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

  const rect = renderer.domElement.getBoundingClientRect();

  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointer, camera);

  const point = new THREE.Vector3();

  if (!raycaster.ray.intersectPlane(floorPlane, point)) return;

  recordHistory();

  const object = addPart(definition, {
    x: point.x,
    y: getBaseHeight({ userData: { definition } }),
    z: point.z
  });

  selectObject(object);
  setStatus(`${definition.name} placed`);
});

/* =========================================
   SELECT OBJECTS IN VIEWPORT
========================================= */

function onPointerDown(event) {
  if (event.button !== 0) return;
  if (transform.dragging) return;

  const rect = renderer.domElement.getBoundingClientRect();

  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(selectable, true);

  if (!hits.length) {
    selectObject(null);
    return;
  }

  let object = hits[0].object;

  while (object && !object.userData.isPartRoot) {
    object = object.parent;
  }

  if (object) selectObject(object);
}

renderer.domElement.addEventListener("pointerdown", onPointerDown);

/* =========================================
   ASSEMBLY TREE
========================================= */

function updateTree() {
  const tree = $("assemblyTree");
  tree.innerHTML = "";

  $("treeCount").textContent = `${selectable.length} PARTS`;

  if (!selectable.length) {
    tree.innerHTML =
      '<div class="tree-empty">Your assembly will appear here.</div>';
    return;
  }

  selectable.forEach(object => {
    const item = document.createElement("div");
    item.className =
      "tree-item" + (object === selected ? " selected" : "");

    const name = document.createElement("span");
    name.textContent = "◇  " + object.userData.partName;

    const remove = document.createElement("button");
    remove.textContent = "×";
    remove.title = "Delete part";

    item.append(name, remove);

    item.addEventListener("click", () => selectObject(object));

    remove.addEventListener("click", event => {
      event.stopPropagation();
      recordHistory();
      removePart(object);
    });

    tree.appendChild(item);
  });
}

function updateEmptyHint() {
  $("emptyHint").style.display =
    selectable.length === 0 ? "block" : "none";
}

/* =========================================
   IMPORT STL / GLB / GLTF
========================================= */

const stlLoader = new STLLoader();
const gltfLoader = new GLTFLoader();

$("modelFile").addEventListener("change", async event => {
  const files = Array.from(event.target.files || []);

  for (const file of files) {
    const extension = file.name.split(".").pop().toLowerCase();

    try {
      if (extension === "stl") {
        const geometry = stlLoader.parse(await file.arrayBuffer());
        geometry.computeVertexNormals();

        const mesh = new THREE.Mesh(
          geometry,
          material("#c9cdd4")
        );

        mesh.castShadow = true;
        mesh.receiveShadow = true;

        finishImportedModel(mesh, file.name);
      } else if (extension === "glb" || extension === "gltf") {
        const url = URL.createObjectURL(file);

        gltfLoader.load(
          url,
          gltf => {
            finishImportedModel(gltf.scene, file.name);
            URL.revokeObjectURL(url);
          },
          undefined,
          error => {
            console.error(error);
            URL.revokeObjectURL(url);
            setStatus(`Could not import ${file.name}`);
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

function finishImportedModel(model, filename) {
  const wrapper = new THREE.Group();
  wrapper.add(model);

  wrapper.userData.isPartRoot = true;
  wrapper.userData.partId = nextId++;
  wrapper.userData.partName = filename.replace(/\.[^/.]+$/, "");
  wrapper.userData.definition = {
    name: wrapper.userData.partName,
    type: "imported",
    category: "Imported"
  };
  wrapper.userData.imported = true;

  const bounds = new THREE.Box3().setFromObject(wrapper);
  const center = bounds.getCenter(new THREE.Vector3());

  wrapper.position.sub(center);

  scene.add(wrapper);
  selectable.push(wrapper);

  selectObject(wrapper);
  updateTree();
  updateEmptyHint();

  setStatus(`Imported ${filename}`);
}

/* =========================================
   SAVE AND LOAD
========================================= */

function projectData() {
  return {
    version: 3,
    name: $("projectName").value,
    pitch: PITCH,
    thickness: THICKNESS,
    parts: selectable
      .filter(object => !object.userData.imported)
      .map(object => ({
        definition: object.userData.definition,
        name: object.userData.partName,
        position: object.position.toArray(),
        rotation: object.rotation.toArray().slice(0, 3),
        scale: object.scale.toArray(),
        color: getObjectColor(object)
      }))
  };
}

function downloadFile(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();

  URL.revokeObjectURL(url);
}

$("saveBtn").addEventListener("click", () => {
  const data = projectData();

  downloadFile(
    JSON.stringify(data, null, 2),
    `${data.name || "BetaCAD"}.json`,
    "application/json"
  );

  if (selectable.some(object => object.userData.imported)) {
    alert("Imported models are not embedded in JSON. Keep their original files and import them again when reopening.");
  }

  setStatus("Project saved");
});

$("loadBtn").addEventListener("click", () => $("projectFile").click());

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

  $("projectName").value = data.name || "Untitled Robot";

  for (const saved of data.parts || []) {
    const definition = saved.definition || partDefinitions.find(
      part => part.name === saved.name
    );

    if (!definition) continue;

    const object = addPart(definition, {
      x: saved.position?.[0] ?? 0,
      y: saved.position?.[1] ?? getBaseHeight({
        userData: { definition }
      }),
      z: saved.position?.[2] ?? 0
    });

    object.rotation.fromArray(saved.rotation || [0, 0, 0]);
    object.scale.fromArray(saved.scale || [1, 1, 1]);
    object.userData.partName = saved.name || definition.name;

    if (saved.color) setObjectColor(object, saved.color);
  }

  restoring = false;

  selectObject(null);
  updateTree();
  updateEmptyHint();
}

/* =========================================
   UNDO / REDO
========================================= */

function recordHistory() {
  if (restoring) return;

  history.push(JSON.stringify(projectData()));

  if (history.length > 40) history.shift();

  future = [];
}

function undo() {
  if (!history.length) return;

  future.push(JSON.stringify(projectData()));

  restoreProject(JSON.parse(history.pop()));
  setStatus("Undo");
}

function redo() {
  if (!future.length) return;

  history.push(JSON.stringify(projectData()));

  restoreProject(JSON.parse(future.pop()));
  setStatus("Redo");
}

$("undoBtn").addEventListener("click", undo);
$("redoBtn").addEventListener("click", redo);

/* =========================================
   DELETE / DUPLICATE
========================================= */

$("deleteBtn").addEventListener("click", () => {
  if (!selected) return;

  recordHistory();
  removePart(selected);
});

$("duplicateBtn").addEventListener("click", duplicateSelected);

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
  const result = exporter.parse(scene, { binary: true });

  downloadFile(
    result,
    `${$("projectName").value || "BetaCAD"}.stl`,
    "application/octet-stream"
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

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
    event.preventDefault();
    undo();
  }

  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "d") {
    event.preventDefault();
    duplicateSelected();
  }
});

/* =========================================
   STATUS / RENDERING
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
updateInspector();
updateTree();
updateEmptyHint();
resizeRenderer();
animate();

setStatus("Ready · X/Z 12.7 mm · Y 6.35 mm");

console.log("BetaCAD loaded");
console.log("Hole spacing:", PITCH, "mm");
console.log("Hole diameter:", HOLE_DIAMETER, "mm");
console.log("Structural thickness:", THICKNESS, "mm");
console.log("Vertical snap:", VERTICAL_SNAP, "mm");
