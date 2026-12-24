
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import { OrbitControls } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/controls/TransformControls.js";
import { STLExporter } from "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/exporters/STLExporter.js";

const $ = id => document.getElementById(id);

const partCatalog = [
  {id:"beam2",name:"2x Beam",category:"structure",detail:"2-hole structural beam",symbol:"▰",kind:"beam",size:[2,.22,.42],color:"#d5dce7"},
  {id:"beam4",name:"4x Beam",category:"structure",detail:"4-hole structural beam",symbol:"▰",kind:"beam",size:[4,.22,.42],color:"#d5dce7"},
  {id:"beam6",name:"6x Beam",category:"structure",detail:"6-hole structural beam",symbol:"▰",kind:"beam",size:[6,.22,.42],color:"#d5dce7"},
  {id:"beam8",name:"8x Beam",category:"structure",detail:"8-hole structural beam",symbol:"▰",kind:"beam",size:[8,.22,.42],color:"#d5dce7"},
  {id:"plate4",name:"4x Plate",category:"structure",detail:"Flat mounting plate",symbol:"▤",kind:"plate",size:[4,.22,2],color:"#cbd3df"},
  {id:"angle",name:"Angle Beam",category:"structure",detail:"Right-angle support",symbol:"⌜",kind:"angle",size:[3,.22,3],color:"#cbd3df"},
  {id:"connector",name:"Corner Connector",category:"structure",detail:"90° connector block",symbol:"⌞",kind:"connector",size:[.7,.7,.7],color:"#e0b84c"},
  {id:"pin",name:"Connector Pin",category:"structure",detail:"Short friction pin",symbol:"●",kind:"pin",size:[.22,.85,.22],color:"#d9a72e"},
  {id:"axle",name:"Axle",category:"motion",detail:"Square axle shaft",symbol:"━",kind:"axle",size:[.2,2.5,.2],color:"#9ba9ba"},
  {id:"gear12",name:"12-tooth Gear",category:"motion",detail:"Small drive gear",symbol:"⚙",kind:"gear",size:[1.15,.28,1.15],color:"#d9b54b"},
  {id:"gear36",name:"36-tooth Gear",category:"motion",detail:"Large driven gear",symbol:"⚙",kind:"gear",size:[2.5,.32,2.5],color:"#d9b54b"},
  {id:"wheel",name:"Wheel + Tire",category:"motion",detail:"Drive wheel assembly",symbol:"◉",kind:"wheel",size:[1.9,.75,1.9],color:"#313a46"},
  {id:"motor",name:"Smart Motor",category:"electronics",detail:"Motor housing (visual)",symbol:"▣",kind:"motor",size:[1.3,1.1,1.1],color:"#526f91"},
  {id:"brain",name:"Robot Brain",category:"electronics",detail:"VEX IQ brain (visual)",symbol:"▣",kind:"brain",size:[2.5,1.1,1.5],color:"#d7a92e"},
  {id:"battery",name:"Battery",category:"electronics",detail:"Battery pack (visual)",symbol:"▱",kind:"battery",size:[1.5,.65,.9],color:"#6d8299"},
  {id:"distance",name:"Distance Sensor",category:"electronics",detail:"Sensor housing (visual)",symbol:"◉",kind:"sensor",size:[.8,.6,.7],color:"#647f9d"}
];

let scene, camera, renderer, orbit, transform, grid;
let selected = null;
let objects = [];
let currentTool = "select";
let snapEnabled = true;
let gridVisible = true;
let activeCategory = "all";
let idCounter = 1;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const sceneRoot = new THREE.Group();

init();
renderParts();
animate();

function init() {
  const viewport = $("viewport");

  scene = new THREE.Scene();
  scene.background = new THREE.Color("#0b111a");

  camera = new THREE.PerspectiveCamera(
    45,
    viewport.clientWidth / viewport.clientHeight,
    .1,
    1000
  );
  camera.position.set(12,11,15);

  renderer = new THREE.WebGLRenderer({
    antialias:true,
    preserveDrawingBuffer:true
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
  renderer.setSize(viewport.clientWidth,viewport.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  viewport.prepend(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xc8dcff,0x28313e,2.1));

  const key = new THREE.DirectionalLight(0xffffff,2.2);
  key.position.set(8,14,10);
  key.castShadow = true;
  scene.add(key);

  const fill = new THREE.DirectionalLight(0x5b9cff,.65);
  fill.position.set(-8,5,-6);
  scene.add(fill);

  scene.add(sceneRoot);

  grid = new THREE.GridHelper(30,60,0x42556c,0x243346);
  grid.position.y = -.13;
  scene.add(grid);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(200,200),
    new THREE.ShadowMaterial({opacity:.16})
  );
  floor.rotation.x = -Math.PI/2;
  floor.position.y = -.15;
  floor.receiveShadow = true;
  scene.add(floor);

  orbit = new OrbitControls(camera,renderer.domElement);
  orbit.enableDamping = true;
  orbit.dampingFactor = .07;
  orbit.target.set(0,1,0);

  transform = new TransformControls(camera,renderer.domElement);
  transform.setMode("translate");
  transform.addEventListener("dragging-changed",e => {
    orbit.enabled = !e.value;
  });

  transform.addEventListener("objectChange",() => {
    if(selected) {
      updatePropertiesFromObject();
      updateCoordinates();
    }
  });

  scene.add(transform);

  renderer.domElement.addEventListener("pointerdown",onViewportPointer);
  window.addEventListener("resize",onResize);

  bindUI();
  updateInspector();
  updateStats();
}

function makeMaterial(color,roughness=.58) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness:.12
  });
}

function createPartMesh(def) {
  const group = new THREE.Group();
  const material = makeMaterial(def.color);
  const dark = makeMaterial("#202b39");
  const holeMat = makeMaterial("#080e16",.9);

  const addBox = (w,h,d,mat=material,x=0,y=0,z=0) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w,h,d),
      mat
    );
    mesh.position.set(x,y,z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  const addCylinder = (r1,r2,len,mat=material,x=0,y=0,z=0,rotX=Math.PI/2) => {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(r1,r2,len,24),
      mat
    );
    mesh.position.set(x,y,z);
    mesh.rotation.x = rotX;
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  };

  const [a,b,c] = def.size;

  switch(def.kind) {
    case "beam": {
      addBox(a,b,c);
      const holes = Math.max(2,Math.round(a));

      for(let i=0;i<holes;i++) {
        const x = -a/2+(i+.5)*a/holes;
        addCylinder(.105,.105,b+.025,holeMat,x,0,0,0);
        addCylinder(.15,.15,.035,dark,x,b/2+.01,0,0);
        addCylinder(.15,.15,.035,dark,x,-b/2-.01,0,0);
      }
      break;
    }

    case "plate":
      addBox(a,b,c);
      for(let x=-1.5;x<=1.5;x+=1) {
        for(let z=-.5;z<=.5;z+=1) {
          addCylinder(.105,.105,b+.025,holeMat,x,0,z,0);
        }
      }
      break;

    case "angle":
      addBox(a,b,.42,material,0,0,-1.3);
      addBox(.42,b,c,material,-1.3,0,0);

      for(let i=0;i<3;i++) {
        addCylinder(.1,.1,b+.03,holeMat,-1.3,0,-2.2+i*.9,0);
        addCylinder(.1,.1,b+.03,holeMat,-2.2+i*.9,0,-1.3,0);
      }
      break;

    case "connector":
      addBox(a,b,c);
      addCylinder(.13,.13,b+.03,holeMat,0,0,0,0);
      addCylinder(.13,.13,a+.03,holeMat,0,0,0,Math.PI/2);
      break;

    case "pin":
      addCylinder(.13,.13,c,material,0,0,0,0);
      addCylinder(.19,.19,.16,dark,0,b/2-.05,0,0);
      break;

    case "axle":
      addBox(a,b,c);
      addBox(a*1.6,.12,c*1.6,material,0,b/2-.12,0);
      break;

    case "gear": {
      const radius = a/2;
      addCylinder(radius,radius,b,material,0,0,0,0);

      const teeth = def.id==="gear12" ? 12 : 36;

      for(let i=0;i<teeth;i++) {
        const angle = i/teeth*Math.PI*2;
        addBox(
          .18,b,.16,material,
          Math.cos(angle)*(radius+.035),
          0,
          Math.sin(angle)*(radius+.035)
        ).rotation.y = -angle;
      }

      addCylinder(.19,.19,b+.04,holeMat,0,0,0,0);
      break;
    }

    case "wheel":
      addCylinder(a/2,a/2,b,material,0,0,0,0);
      addCylinder(a/2-.13,a/2-.13,b+.04,dark,0,0,0,0);
      addCylinder(.19,.19,b+.06,holeMat,0,0,0,0);
      break;

    case "motor":
      addBox(a,b,c);
      addBox(.5,.45,.5,dark,a/2+.18,0,0);
      addCylinder(.17,.17,.7,makeMaterial("#b9c5d3"),a/2+.48,0,0,Math.PI/2);
      break;

    case "brain":
      addBox(a,b,c);
      addBox(1.1,.08,.08,dark,0,b/2+.04,0);

      for(let i=-1;i<=1;i++) {
        addBox(.18,.13,.12,dark,i*.55,-b/2-.02,c/2-.1);
      }
      break;

    case "battery":
      addBox(a,b,c);
      addBox(.6,.12,.12,dark,0,b/2+.05,0);
      break;

    case "sensor":
      addBox(a,b,c);
      addCylinder(.19,.19,.08,makeMaterial("#172332"),0,0,c/2+.04,0);
      addCylinder(.1,.1,.1,makeMaterial("#65b6ff"),0,0,c/2+.1,0);
      break;
  }

  group.userData = {
    partId:def.id,
    partName:def.name,
    category:def.category,
    defaultColor:def.color
  };

  return group;
}

function addPart(def,position=null,saved=null) {
  const mesh = createPartMesh(def);

  mesh.name = saved?.name || `${def.name} ${idCounter++}`;
  mesh.position.set(...(position || [0,1,0]));

  if(saved) {
    mesh.position.fromArray(saved.position);
    mesh.rotation.set(...saved.rotation);
    mesh.scale.fromArray(saved.scale);

    if(saved.color) setPartColor(mesh,saved.color);
    mesh.name = saved.name;
    mesh.userData.currentColor = saved.color;
  }

  sceneRoot.add(mesh);
  objects.push(mesh);

  selectObject(mesh);
  updateStats();
  updateTree();

  $("emptyHint").style.display = "none";
  setStatus(`${mesh.name} added to assembly`);

  return mesh;
}

function setPartColor(obj,color) {
  obj.traverse(child => {
    if(child.isMesh && child.material && child.material.color) {
      child.material.color.set(color);
    }
  });
}

function getPartDef(id) {
  return partCatalog.find(p => p.id===id);
}

function renderParts() {
  const search = $("partSearch").value.toLowerCase();
  const list = $("partsList");
  list.innerHTML = "";

  const filtered = partCatalog.filter(p =>
    (activeCategory==="all" || p.category===activeCategory) &&
    (p.name.toLowerCase().includes(search) ||
     p.detail.toLowerCase().includes(search))
  );

  filtered.forEach(def => {
    const card = document.createElement("div");
    card.className = "part-card";

    card.innerHTML = `
      <div class="part-preview">${def.symbol}</div>
      <div class="part-info">
        <strong>${def.name}</strong>
        <span>${def.detail}</span>
      </div>
      <div class="add-mark">＋</div>
    `;

    card.addEventListener("click",() => addPart(def));
    list.appendChild(card);
  });

  if(!filtered.length) {
    list.innerHTML = '<div class="tree-empty">No matching components.</div>';
  }
}

function selectObject(obj) {
  selected = obj;
  transform.detach();

  if(obj) transform.attach(obj);

  updateInspector();
  updateTree();
  updateStats();
  updateCoordinates();
}

function deselect() {
  selected = null;
  transform.detach();
  updateInspector();
  updateTree();
  updateStats();
}

function updateInspector() {
  const has = !!selected;

  $("inspectorContent").style.display = has ? "block" : "none";
  $("noSelection").style.display = has ? "none" : "block";
  $("selectedName").textContent = has ? selected.name : "Nothing selected";
  $("selectedType").textContent = has
    ? (getPartDef(selected.userData.partId)?.detail || "Component")
    : "Choose a component in the scene";

  if(!has) return;

  updatePropertiesFromObject();
}

function updatePropertiesFromObject() {
  if(!selected) return;

  const p = selected.position;
  const r = selected.rotation;
  const s = selected.scale;

  [
    ["posX",p.x],["posY",p.y],["posZ",p.z],
    ["rotX",THREE.MathUtils.radToDeg(r.x)],
    ["rotY",THREE.MathUtils.radToDeg(r.y)],
    ["rotZ",THREE.MathUtils.radToDeg(r.z)],
    ["scaleX",s.x],["scaleY",s.y],["scaleZ",s.z]
  ].forEach(([id,value]) => {
    $(id).value = Number(value.toFixed(2));
  });

  $("objectName").value = selected.name;

  const color = selected.userData.currentColor ||
    selected.userData.defaultColor || "#d5dce7";

  $("objectColor").value = color;
  $("colorHex").textContent = color.toUpperCase();
}

function applyTransformInputs() {
  if(!selected) return;

  selected.position.set(num("posX"),num("posY"),num("posZ"));

  selected.rotation.set(
    THREE.MathUtils.degToRad(num("rotX")),
    THREE.MathUtils.degToRad(num("rotY")),
    THREE.MathUtils.degToRad(num("rotZ"))
  );

  selected.scale.set(
    Math.max(.1,num("scaleX")),
    Math.max(.1,num("scaleY")),
    Math.max(.1,num("scaleZ"))
  );

  updateCoordinates();
  updateTree();
}

function num(id) {
  return parseFloat($(id).value)||0;
}

function updateCoordinates() {
  if(!selected) {
    $("coordinates").textContent = "X 0.0   Y 0.0   Z 0.0";
    return;
  }

  const p = selected.position;

  $("coordinates").textContent =
    `X ${p.x.toFixed(1)}   Y ${p.y.toFixed(1)}   Z ${p.z.toFixed(1)}`;
}

function updateStats() {
  $("partCount").textContent = objects.length;
  $("treeCount").textContent = objects.length;
  $("sceneStats").textContent =
    `${objects.length} PARTS · ${selected?1:0} SELECTED`;
}

function updateTree() {
  const tree = $("assemblyTree");
  tree.innerHTML = "";

  if(!objects.length) {
    tree.innerHTML = '<div class="tree-empty">Your assembly is empty.</div>';
    return;
  }

  objects.forEach(obj => {
    const row = document.createElement("div");

    row.className = "tree-item" + (obj===selected ? " selected" : "");
    row.innerHTML = `
      <span class="tree-symbol">◇</span>
      <span>${escapeHtml(obj.name)}</span>
    `;

    row.addEventListener("click",() => selectObject(obj));
    tree.appendChild(row);
  });
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g,char => ({
    "&":"&amp;",
    "<":"&lt;",
    ">":"&gt;",
    '"':"&quot;",
    "'":"&#39;"
  }[char]));
}

function onViewportPointer(event) {
  if(event.button!==0 || transform.dragging) return;

  const rect = renderer.domElement.getBoundingClientRect();

  pointer.x = ((event.clientX-rect.left)/rect.width)*2-1;
  pointer.y = -((event.clientY-rect.top)/rect.height)*2+1;

  raycaster.setFromCamera(pointer,camera);

  const hits = raycaster.intersectObjects(sceneRoot.children,true);

  if(hits.length) {
    let obj = hits[0].object;

    while(obj.parent && obj.parent!==sceneRoot) {
      obj = obj.parent;
    }

    selectObject(obj);
  } else {
    deselect();
  }
}

function setTool(tool) {
  currentTool = tool;

  document.querySelectorAll("[data-tool]").forEach(button => {
    button.classList.toggle("active",button.dataset.tool===tool);
  });

  transform.setMode(
    tool==="translate" ? "translate" :
    tool==="rotate" ? "rotate" :
    tool==="scale" ? "scale" : "translate"
  );

  if(selected) transform.attach(selected);

  transform.showX = tool!=="select";
  transform.showY = tool!=="select";
  transform.showZ = tool!=="select";

  setStatus(`${tool[0].toUpperCase()+tool.slice(1)} tool active`);
}

function setView(view) {
  const target = orbit.target.clone();
  const distance = 20;

  if(view==="top") camera.position.set(target.x,target.y+distance,target.z+.001);
  if(view==="front") camera.position.set(target.x,target.y+3,target.z+distance);
  if(view==="side") camera.position.set(target.x+distance,target.y+3,target.z);
  if(view==="iso") camera.position.set(target.x+12,target.y+11,target.z+15);

  camera.lookAt(target);
  orbit.update();
}

function duplicateSelected() {
  if(!selected) return;

  const def = getPartDef(selected.userData.partId);
  const data = serializeObject(selected);

  data.name = selected.name+" copy";
  data.position = [
    selected.position.x+1,
    selected.position.y,
    selected.position.z+1
  ];

  const clone = addPart(def,null,data);
  setStatus(`${clone.name} duplicated`);
}

function deleteSelected() {
  if(!selected) return;

  const name = selected.name;

  sceneRoot.remove(selected);
  objects = objects.filter(obj => obj!==selected);
  selected = null;

  transform.detach();
  updateInspector();
  updateTree();
  updateStats();
  updateCoordinates();

  $("emptyHint").style.display = objects.length ? "none" : "flex";
  setStatus(`${name} deleted`);
}

function centerSelected() {
  if(!selected) return;

  selected.position.set(0,1,0);
  updateInspector();
  updateCoordinates();
}

function serializeObject(obj) {
  return {
    partId:obj.userData.partId,
    name:obj.name,
    position:obj.position.toArray(),
    rotation:[obj.rotation.x,obj.rotation.y,obj.rotation.z],
    scale:obj.scale.toArray(),
    color:obj.userData.currentColor || obj.userData.defaultColor
  };
}

function saveProject() {
  const data = {
    app:"BetaCAD",
    team:"839B Cautiontape Beta",
    version:"0.2.0",
    savedAt:new Date().toISOString(),
    objects:objects.map(serializeObject)
  };

  downloadBlob(
    JSON.stringify(data,null,2),
    "betacad-project.json",
    "application/json"
  );

  $("saveState").textContent = "EXPORTED";
  setStatus("Project JSON exported");
}

function loadProject(data) {
  if(!data || !Array.isArray(data.objects)) {
    throw new Error("This file is not a valid BetaCAD project.");
  }

  objects.forEach(obj => sceneRoot.remove(obj));
  objects = [];
  selected = null;
  transform.detach();

  data.objects.forEach(item => {
    const def = getPartDef(item.partId);
    if(def) addPart(def,null,item);
  });

  $("emptyHint").style.display = objects.length ? "none" : "flex";

  deselect();
  setStatus("Project loaded");
}

function exportSTL() {
  const exporter = new STLExporter();
  const exportScene = new THREE.Scene();

  const source = selected ? selected : sceneRoot;
  const clone = source.clone(true);

  exportScene.add(clone);

  const result = exporter.parse(exportScene,{binary:true});

  const blob = new Blob([result],{
    type:"application/octet-stream"
  });

  downloadBlob(
    blob,
    selected ? "betacad-selected-part.stl" : "betacad-assembly.stl",
    "application/octet-stream"
  );

  setStatus("STL export created");
}

function downloadBlob(data,name,type) {
  const blob = data instanceof Blob
    ? data
    : new Blob([data],{type});

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = name;
  link.click();

  URL.revokeObjectURL(url);
}

function setStatus(message) {
  $("statusMessage").textContent = message;
}

function bindUI() {
  $("partSearch").addEventListener("input",renderParts);

  document.querySelectorAll(".category-tab").forEach(button => {
    button.addEventListener("click",() => {
      activeCategory = button.dataset.category;

      document.querySelectorAll(".category-tab").forEach(tab => {
        tab.classList.toggle("active",tab===button);
      });

      renderParts();
    });
  });

  document.querySelectorAll("[data-tool]").forEach(button => {
    button.addEventListener("click",() => setTool(button.dataset.tool));
  });

  document.querySelectorAll("[data-view]").forEach(button => {
    button.addEventListener("click",() => setView(button.dataset.view));
  });

  $("gridToggle").addEventListener("click",() => {
    gridVisible = !gridVisible;
    grid.visible = gridVisible;
    $("gridToggle").classList.toggle("active",gridVisible);
  });

  $("snapToggle").addEventListener("click",() => {
    snapEnabled = !snapEnabled;

    transform.setTranslationSnap(snapEnabled ? .25 : null);
    transform.setRotationSnap(
      snapEnabled ? THREE.MathUtils.degToRad(15) : null
    );

    $("snapToggle").querySelector("span").textContent =
      `Snap: ${snapEnabled?"On":"Off"}`;

    $("snapToggle").classList.toggle("active",snapEnabled);
  });

  [
    "posX","posY","posZ",
    "rotX","rotY","rotZ",
    "scaleX","scaleY","scaleZ"
  ].forEach(id => {
    $(id).addEventListener("change",applyTransformInputs);
  });

  $("objectName").addEventListener("input",() => {
    if(!selected) return;

    selected.name = $("objectName").value || "Component";
    $("selectedName").textContent = selected.name;
    updateTree();
  });

  $("objectColor").addEventListener("input",() => {
    if(!selected) return;

    const color = $("objectColor").value;

    selected.userData.currentColor = color;
    setPartColor(selected,color);
    $("colorHex").textContent = color.toUpperCase();
  });

  $("resetColorBtn").addEventListener("click",() => {
    if(!selected) return;

    const color = selected.userData.defaultColor;

    selected.userData.currentColor = color;
    setPartColor(selected,color);
    updatePropertiesFromObject();
  });

  $("duplicateBtn").addEventListener("click",duplicateSelected);
  $("duplicateActionBtn").addEventListener("click",duplicateSelected);
  $("deleteBtn").addEventListener("click",deleteSelected);
  $("deselectBtn").addEventListener("click",deselect);
  $("centerBtn").addEventListener("click",centerSelected);
  $("saveProjectBtn").addEventListener("click",saveProject);
  $("exportStlBtn").addEventListener("click",exportSTL);

  $("newProjectBtn").addEventListener("click",() => {
    if(objects.length && !confirm("Start a new project? Unsaved changes will be lost.")) {
      return;
    }

    objects.forEach(obj => sceneRoot.remove(obj));
    objects = [];

    deselect();

    $("emptyHint").style.display = "flex";
    $("projectName").textContent = "Untitled Robot";

    updateTree();
    updateStats();
    setStatus("New project created");
  });

  $("loadFileInput").addEventListener("change",async event => {
    const file = event.target.files[0];
    if(!file) return;

    try {
      loadProject(JSON.parse(await file.text()));
    } catch(error) {
      alert(error.message);
    }

    event.target.value = "";
  });

  $("projectName").addEventListener("dblclick",() => {
    $("loadFileInput").click();
  });

  window.addEventListener("keydown",event => {
    if(["INPUT","TEXTAREA"].includes(document.activeElement.tagName)) return;

    if(event.key==="Delete" || event.key==="Backspace") deleteSelected();

    if(event.key.toLowerCase()==="q") setTool("select");
    if(event.key.toLowerCase()==="w") setTool("translate");
    if(event.key.toLowerCase()==="e") setTool("rotate");
    if(event.key.toLowerCase()==="r") setTool("scale");

    if((event.ctrlKey||event.metaKey) && event.key.toLowerCase()==="d") {
      event.preventDefault();
      duplicateSelected();
    }
  });

  transform.setTranslationSnap(.25);
  transform.setRotationSnap(THREE.MathUtils.degToRad(15));
}

function onResize() {
  const viewport = $("viewport");

  camera.aspect = viewport.clientWidth/viewport.clientHeight;
  camera.updateProjectionMatrix();

  renderer.setSize(viewport.clientWidth,viewport.clientHeight);
}

function animate() {
  requestAnimationFrame(animate);
  orbit.update();
  renderer.render(scene,camera);
}
