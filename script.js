
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/* =========================================
   BETACAD — TEAM 839B
   VEX IQ CONSTRUCTION WORKSPACE
========================================= */

const PITCH = 12.7;
const HOLE_DIAMETER = 4.2;
const HOLE_RADIUS = HOLE_DIAMETER / 2;
const BEAM_THICKNESS = 6.35;

const $ = id => document.getElementById(id);

const viewport = $("viewport");
const partsList = $("partsList");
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

const camera = new THREE.PerspectiveCamera(
  45,
  Math.max(1, viewport.clientWidth) /
    Math.max(1, viewport.clientHeight),
  0.1,
  10000
);

camera.position.set(240, 190, 260);

renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(viewport.clientWidth, viewport.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
viewport.prepend(renderer.domElement);

const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.dampingFactor = 0.07;
orbit.target.set(0, 10, 0);
orbit.maxPolarAngle = Math.PI * 0.49;

scene.add(new THREE.HemisphereLight(0xffffff, 0x343b48, 2));

const mainLight = new THREE.DirectionalLight(0xffffff, 2.3);
mainLight.position.set(150, 250, 120);
mainLight.castShadow = true;
scene.add(mainLight);

const fillLight = new THREE.DirectionalLight(0x789bff, 0.7);
fillLight.position.set(-150, 100, -100);
scene.add(fillLight);

const grid = new THREE.GridHelper(
  PITCH * 80,
  80,
  0x71809a,
  0x303744
);
grid.position.y = 0;
scene.add(grid);

const axes = new THREE.AxesHelper(70);
axes.position.y = 0.2;
scene.add(axes);

/* =========================================
   TRANSFORM CONTROLS
========================================= */

const transform = new TransformControls(camera, renderer.domElement);

// Three.js version used by this project:
scene.add(transform);

transform.setMode("translate");
transform.setSpace("world");
transform.setTranslationSnap(null);
transform.setRotationSnap(THREE.MathUtils.degToRad(15));
transform.setScaleSnap(0.1);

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

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const selectable = [];

const floorPlane = new THREE.Plane(
  new THREE.Vector3(0, 1, 0),
  0
);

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
  const query = $("partSearch").value.trim().toLowerCase();

  const filtered = partDefinitions.filter(part => {
    const categoryMatch =
      activeCategory === "All" || part.category === activeCategory;
    const searchMatch = part.name.toLowerCase().includes(query);
    return categoryMatch && searchMatch;
  });

  partsList.innerHTML = "";

  filtered.forEach(part => {
    const button = document.createElement("button");
    button.className = "part-card";
    button.type = "button";
    button.draggable = true;

    button.innerHTML = `
      <div class="part-icon">${part.icon}</div>
      <div class="part-info">
        <strong>${part.name}</strong>
        <span>${part.category} · VEX-style model</span>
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

    partsList.appendChild(button);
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
   MATERIALS AND GEOMETRY HELPERS
========================================= */

function makeMaterial(color = "#d2d6dc", roughness = 0.65) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness: 0.04
  });
}

function roundedRectangleShape(width, height, radius) {
  const shape = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;

  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + radius);
  shape.lineTo(x + width, y + height - radius);
  shape.quadraticCurveTo(
    x + width,
    y + height,
    x + width - radius,
    y + height
  );
  shape.lineTo(x + radius, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - radius);
  shape.lineTo(x, y + radius);
  shape.quadraticCurveTo(x, y, x + radius, y);

  return shape;
}

function addHole(shape, x, y, radius = HOLE_RADIUS) {
  const hole = new THREE.Path();
  hole.absarc(x, y, radius, 0, Math.PI * 2, true);
  shape.holes.push(hole);
}

function extrudedPart(shape, thickness, material) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 32,
    steps: 1
  });

  geometry.translate(0, 0, -thickness / 2);
  geometry.rotateX(-Math.PI / 2);
  geometry.computeVertexNormals();

  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return mesh;
}

/* =========================================
   BEAMS WITH REAL THROUGH-HOLES
========================================= */

function makeBeam(definition, material) {
  const widthPitch = definition.width || 1;
  const lengthPitch = definition.length || 4;

  const width = widthPitch * PITCH;
  const length = lengthPitch * PITCH;
  const shape = roundedRectangleShape(
    width,
    length,
    Math.min(3.2, width / 4)
  );

  if (widthPitch === 1) {
    // One row of holes along the beam.
    for (let i = 0; i < lengthPitch; i++) {
      const y = -length / 2 + PITCH / 2 + i * PITCH;
      addHole(shape, 0, y);
    }

    // The center hole on these beam sizes is an additional hole.
    if (lengthPitch >= 2 && lengthPitch % 2 === 0) {
      addHole(shape, 0, 0);
    }
  } else {
    // Two outer rows of holes.
    const outerRows = [-PITCH / 2, PITCH / 2];

    outerRows.forEach(x => {
      for (let i = 0; i < lengthPitch; i++) {
        const y = -length / 2 + PITCH / 2 + i * PITCH;
        addHole(shape, x, y);
      }
    });

    // Offset center row used by the wider beam pattern.
    for (let i = 0; i < lengthPitch; i++) {
      const y = -length / 2 + i * PITCH;
      addHole(shape, 0, y);
    }
  }

  const mesh = extrudedPart(shape, BEAM_THICKNESS, material);
  const group = new THREE.Group();
  group.add(mesh);

  return group;
}

/* =========================================
   PLATES WITH REAL THROUGH-HOLES
========================================= */

function makePlate(definition, material) {
  const width = (definition.width || 2) * PITCH;
  const length = (definition.length || 4) * PITCH;

  const shape = roundedRectangleShape(
    width,
    length,
    3.2
  );

  const columns = definition.width || 2;
  const rows = definition.length || 4;

  for (let xIndex = 0; xIndex < columns; xIndex++) {
    for (let yIndex = 0; yIndex < rows; yIndex++) {
      const x = -width / 2 + PITCH / 2 + xIndex * PITCH;
      const y = -length / 2 + PITCH / 2 + yIndex * PITCH;
      addHole(shape, x, y);
    }
  }

  const mesh = extrudedPart(shape, BEAM_THICKNESS, material);
  const group = new THREE.Group();
  group.add(mesh);

  return group;
}

/* =========================================
   OTHER BUILT-IN PARTS
========================================= */

function makePin(material) {
  const group = new THREE.Group();

  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(2.0, 2.0, 12.7, 24),
    material
  );
  shaft.castShadow = true;
  group.add(shaft);

  const head = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 3.2, 2.2, 24),
    material
  );
  head.position.y = 7.45;
  head.castShadow = true;
  group.add(head);

  return group;
}

function makeAxle(definition, material) {
  const length = (definition.length || 4) * PITCH;
  const geometry = new THREE.BoxGeometry(3.18, length, 3.18);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;

  const group = new THREE.Group();
  group.add(mesh);
  return group;
}

function makeGear(definition, material) {
  const teeth = definition.teeth || 12;
  const radius = teeth * 1.25;
  const shape = new THREE.Shape();

  for (let i = 0; i < teeth * 4; i++) {
    const angle = (i / (teeth * 4)) * Math.PI * 2;
    const tooth = i % 4 === 0 || i % 4 === 1;
    const r = tooth ? radius : radius * 0.88;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;

    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }

  shape.closePath();
  addHole(shape, 0, 0, 3.18 / 2);

  const mesh = extrudedPart(shape, 6.35, material);
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}

function makeWheel(material, withTire = false) {
  const group = new THREE.Group();

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(19, 19, 12.7, 48),
    material
  );
  rim.rotation.z = Math.PI / 2;
  rim.castShadow = true;
  group.add(rim);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(5.5, 5.5, 14, 32),
    makeMaterial("#858d99")
  );
  hub.rotation.z = Math.PI / 2;
  hub.castShadow = true;
  group.add(hub);

  if (withTire) {
    const tire = new THREE.Mesh(
      new THREE.TorusGeometry(18, 5, 16, 48),
      makeMaterial("#25282d")
    );
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    group.add(tire);
  }

  return group;
}

function makeBoxPart(width, height, depth, material) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    material
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  const group = new THREE.Group();
  group.add(mesh);
  return group;
}

function buildPart(definition, color = "#d2d6dc") {
  const material = makeMaterial(color);

  switch (definition.type) {
    case "beam":
      return makeBeam(definition, material);
    case "plate":
      return makePlate(definition, material);
    case "pin":
      return makePin(material);
    case "axle":
      return makeAxle(definition, material);
    case "gear":
      return makeGear(definition, material);
    case "wheel":
      return makeWheel(material, false);
    case "tire":
      return makeWheel(material, true);
    case "motor":
      return makeBoxPart(38, 38, 38, material);
    case "brain":
      return makeBoxPart(58, 25, 48, material);
    case "battery":
      return makeBoxPart(45, 18, 28, material);
    case "sensor":
      return makeBoxPart(24, 18, 20, material);
    default:
      return makeBoxPart(12.7, 6.35, 12.7, material);
  }
}

/* =========================================
   PART MANAGEMENT
========================================= */

function getPartHeight(definition) {
  if (definition.type === "beam" || definition.type === "plate") {
    return BEAM_THICKNESS;
  }
  return 6.35;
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

  wrapper.position.y = 0;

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

    if (child.material) {
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];

      materials.forEach(material => material.dispose());
    }
  });

  selected = null;
  updateInspector();
  updateEmptyHint();
  updateAssemblyTree();
  setStatus("Part deleted");
}

function duplicateSelected() {
  if (!selected) return;

  recordHistory();

  const definition = selected.userData.definition;
  if (!definition || definition.type === "imported") {
    setStatus("Imported models cannot be duplicated in this version");
    return;
  }

  const clone = addPart(
    definition,
    {
      x: selected.position.x + PITCH,
      y: selected.position.y,
      z: selected.position.z + PITCH
    }
  );

  clone.rotation.copy(selected.rotation);
  updateInspector();
  setStatus("Part duplicated");
}

/* =========================================
   SELECTION AND INSPECTOR
========================================= */

function selectObject(object) {
  selected = object || null;

  if (selected) {
    if (currentTool === "select") {
      transform.detach();
    } else {
      transform.attach(selected);
    }
  } else {
    transform.detach();
  }

  updateInspector();
  updateAssemblyTree();
}

function updateInspector() {
  const noSelection = $("noSelection");
  const panel = $("selectionPanel");

  if (!selected) {
    noSelection.hidden = false;
    panel.hidden = true;
    return;
  }

  noSelection.hidden = true;
  panel.hidden = false;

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

    const oldMaterial = child.material;
    const newMaterial = Array.isArray(oldMaterial)
      ? oldMaterial.map(item => item.clone())
      : oldMaterial.clone();

    if (Array.isArray(newMaterial)) {
      newMaterial.forEach(item => item.color.set(color));
    } else {
      newMaterial.color.set(color);
    }

    child.material = newMaterial;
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
   VEX GRID SNAPPING
========================================= */

function snapPart(object) {
  object.position.x =
    Math.round(object.position.x / PITCH) * PITCH;

  object.position.z =
    Math.round(object.position.z / PITCH) * PITCH;

  const baseHeight =
    object.userData.definition?.type === "beam" ||
    object.userData.definition?.type === "plate"
      ? BEAM_THICKNESS / 2
      : 3.175;

  object.position.y =
    baseHeight +
    Math.round((object.position.y - baseHeight) / PITCH) * PITCH;
}

function snapAllParts() {
  selectable.forEach(snapPart);
}

$("snapBtn").addEventListener("click", () => {
  snapEnabled = !snapEnabled;
  $("snapBtn").classList.toggle("active", snapEnabled);

  if (snapEnabled) {
    snapAllParts();
    setStatus("VEX 12.7 mm snapping enabled");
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
    button.classList.toggle(
      "active",
      button.dataset.tool === tool
    );
  });

  if (tool === "select") {
    transform.detach();
    orbit.enabled = true;
  } else {
    transform.setMode(tool === "translate" ? "translate" : tool);
    if (selected) transform.attach(selected);
  }

  setStatus(`${tool.charAt(0).toUpperCase()}${tool.slice(1)} tool selected`);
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
   SELECT PARTS IN THE VIEWPORT
========================================= */

function updatePointer(event) {
  const rect = renderer.domElement.getBoundingClientRect();

  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
}

function onPointerDown(event) {
  if (event.button !== 0) return;
  if (transform.dragging || transform.axis !== null) return;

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
   DRAG AND DROP FROM PARTS LIBRARY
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

  if (!raycaster.ray.intersectPlane(floorPlane, point)) {
    setStatus("Could not find a position on the workspace");
    return;
  }

  recordHistory();

  const object = addPart(definition, {
    x: point.x,
    y: getPartHeight(definition) / 2,
    z: point.z
  });

  if (snapEnabled) snapPart(object);

  selectObject(object);
  setStatus(`${definition.name} added to workspace`);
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
    deleteButton.title = "Delete part";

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
   IMPORT EXTERNAL CAD MODELS
========================================= */

const stlLoader = new STLLoader();
const gltfLoader = new GLTFLoader();

$("modelFile").addEventListener("change", async event => {
  const files = [...event.target.files];

  for (const file of files) {
    try {
      const extension = file.name.split(".").pop().toLowerCase();

      if (extension === "stl") {
        const buffer = await file.arrayBuffer();
        const geometry = stlLoader.parse(buffer);
        geometry.computeVertexNormals();

        const mesh = new THREE.Mesh(
          geometry,
          makeMaterial("#b7beca")
        );

        geometry.computeBoundingBox();

        const center = new THREE.Vector3();
        geometry.boundingBox.getCenter(center);
        geometry.translate(-center.x, -center.y, -center.z);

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
   PROJECT SAVE AND LOAD
========================================= */

function serializeProject() {
  return {
    version: 2,
    projectName: $("projectName").value,
    pitch: PITCH,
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
  if (!mesh?.material?.color) return "#d2d6dc";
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
  const blob = new Blob(
    [JSON.stringify(data, null, 2)],
    { type: "application/json" }
  );

  downloadBlob(
    blob,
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
    setStatus("Could not open project file");
  }

  event.target.value = "";
});

function restoreProject(data) {
  restoring = true;

  transform.detach();

  [...selectable].forEach(object => {
    scene.remove(object);
  });

  selectable.length = 0;
  selected = null;
  nextId = 1;

  $("projectName").value = data.projectName || "Untitled Robot";

  (data.parts || []).forEach(saved => {
    const definition = saved.definition;
    if (!definition) return;

    const object = addPart(definition, {
      x: saved.position?.[0] ?? 0,
      y: saved.position?.[1] ?? getPartHeight(definition) / 2,
      z: saved.position?.[2] ?? 0
    }, false);

    object.rotation.fromArray(saved.rotation || [0, 0, 0]);
    object.scale.fromArray(saved.scale || [1, 1, 1]);
    object.userData.partName = saved.name || definition.name;

    setObjectColor(object, saved.color || "#d2d6dc");
  });

  restoring = false;

  selectObject(null);
  updateEmptyHint();
  updateAssemblyTree();
}

/* =========================================
   UNDO AND REDO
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

  const previous = JSON.parse(history.pop());
  restoreProject(previous);

  setStatus("Undo");
}

function redo() {
  if (!future.length) return;

  history.push(JSON.stringify(serializeProject()));

  const next = JSON.parse(future.pop());
  restoreProject(next);

  setStatus("Redo");
}

$("undoBtn").addEventListener("click", undo);
$("redoBtn").addEventListener("click", redo);

/* =========================================
   STL EXPORT
========================================= */

$("exportBtn").addEventListener("click", () => {
  if (!selectable.length) {
    setStatus("Add some parts before exporting");
    return;
  }

  scene.updateMatrixWorld(true);

  const exporter = new STLExporter();
  const stl = exporter.parse(scene, { binary: true });

  const blob = new Blob([stl], {
    type: "application/octet-stream"
  });

  downloadBlob(
    blob,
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
   STATUS AND RENDER LOOP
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

setStatus("Ready · VEX IQ workspace loaded");

console.log("BetaCAD loaded successfully.");
console.log("VEX pitch:", PITCH, "mm");
console.log("Nominal hole diameter:", HOLE_DIAMETER, "mm");
