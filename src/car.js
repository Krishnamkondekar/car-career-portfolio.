// A stylised open-wheel race car built from shapes. +z is the front, y is up.
import * as THREE from 'three'

const paint = new THREE.MeshPhysicalMaterial({ color: 0xb3202e, metalness: 0.45, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 })
const carbon = new THREE.MeshPhysicalMaterial({ color: 0x141a28, metalness: 0.5, roughness: 0.42, clearcoat: 0.6 })
const gold = new THREE.MeshStandardMaterial({ color: 0xd0ab62, metalness: 0.95, roughness: 0.25 })
const ivory = new THREE.MeshStandardMaterial({ color: 0xf3ead7, metalness: 0.1, roughness: 0.4 })
const metal = new THREE.MeshStandardMaterial({ color: 0x9aa1ad, metalness: 0.95, roughness: 0.22 })
const rubber = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, metalness: 0, roughness: 0.85 })
const glow = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff2030, emissiveIntensity: 2.5 })

const v = (p) => new THREE.Vector3(...p)

function add(parent, geometry, material, position = [0, 0, 0], rotation = [0, 0, 0]) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(...position)
  mesh.rotation.set(...rotation)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

// One sub-assembly: these fly in separately during the animation
function part(parent) {
  const group = new THREE.Group()
  parent.add(group)
  return group
}

// Straight strut between two points
function rod(parent, from, to, radius, material) {
  const direction = v(to).sub(v(from))
  const mesh = add(parent, new THREE.CylinderGeometry(radius, radius, direction.length(), 10), material)
  mesh.position.copy(v(from).add(v(to)).multiplyScalar(0.5))
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize())
}

function tube(parent, points, radius, material) {
  const curve = new THREE.CatmullRomCurve3(points.map(v))
  add(parent, new THREE.TubeGeometry(curve, 48, radius, 12, false), material)
}

// Smooth body shell through cross-sections [z, halfWidth, halfHeight, centreY], rear to front
function loft(parent, sections, material, x = 0) {
  const SIDES = 32
  const positions = []
  const indices = []
  const curve = (n) => Math.sign(n) * Math.abs(n) ** 0.65 // rounded-rectangle profile
  const ring = ([z, w, h, y]) => {
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * Math.PI * 2
      positions.push(x + curve(Math.cos(a)) * w, y + curve(Math.sin(a)) * h, z)
    }
  }
  sections.forEach(ring)

  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < SIDES; j++) {
      const a = i * SIDES + j
      const b = i * SIDES + ((j + 1) % SIDES)
      indices.push(a, b, a + SIDES, b, b + SIDES, a + SIDES)
    }
  }

  // End caps get their own vertices so their edges stay crisp
  for (const [section, front] of [[sections[0], false], [sections[sections.length - 1], true]]) {
    const start = positions.length / 3
    ring(section)
    const centre = positions.length / 3
    positions.push(x, section[3], section[0])
    for (let j = 0; j < SIDES; j++) {
      const a = start + j
      const b = start + ((j + 1) % SIDES)
      indices.push(centre, front ? a : b, front ? b : a)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  add(parent, geometry, material)
}

// Flat panel drawn from above as [x, z] points
function plate(parent, outline, thickness, y, material) {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z)))
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
  geometry.rotateX(Math.PI / 2)
  geometry.translate(0, y + thickness, 0)
  add(parent, geometry, material)
}

// Upright panel drawn from the side as [z, y] points
function fin(parent, outline, x, material, thickness = 0.06) {
  const shape = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(z, y)))
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false })
  geometry.rotateY(-Math.PI / 2)
  geometry.translate(x + thickness / 2, 0, 0)
  add(parent, geometry, material)
}

function numberMaterial() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#f3ead7'
  ctx.font = 'italic 900 170px Arial, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('01', 128, 136)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshBasicMaterial({ map: texture, transparent: true })
}

// Returns a hub that can be spun with hub.rotation.x
function makeWheel(parent, side, z, width) {
  const hub = new THREE.Group()
  hub.position.set(side * 1.75, 0, z)
  parent.add(hub)

  const wheel = new THREE.Group()
  wheel.rotation.z = Math.PI / 2 // lay the axle sideways
  hub.add(wheel)

  const half = width / 2
  const profile = [
    [0.44, -half], [0.62, -half], [0.69, -half + 0.04], [0.72, -half + 0.12],
    [0.72, half - 0.12], [0.69, half - 0.04], [0.62, half], [0.44, half],
  ].map(([r, y]) => new THREE.Vector2(r, y))
  add(wheel, new THREE.LatheGeometry(profile, 48), rubber)
  add(wheel, new THREE.CylinderGeometry(0.45, 0.45, width * 0.7, 40), carbon)

  const out = -side // local direction that faces away from the car
  const face = out * half
  add(wheel, new THREE.TorusGeometry(0.43, 0.035, 12, 48), gold, [0, face, 0], [Math.PI / 2, 0, 0])
  add(wheel, new THREE.TorusGeometry(0.57, 0.018, 8, 64), ivory, [0, face + out * 0.005, 0], [Math.PI / 2, 0, 0])

  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 + (i % 2 ? 0.12 : -0.12)
    add(wheel, new THREE.BoxGeometry(0.035, 0.05, 0.36), gold,
      [Math.sin(angle) * 0.24, out * (half - 0.08), Math.cos(angle) * 0.24], [0, angle, 0])
  }
  add(wheel, new THREE.CylinderGeometry(0.11, 0.13, 0.12, 24), metal, [0, out * (half - 0.04), 0])
  add(wheel, new THREE.CylinderGeometry(0.055, 0.055, 0.06, 6), paint, [0, out * (half + 0.04), 0])
  return hub
}

export function buildCar() {
  const careerCar = new THREE.Group()
  const chassis = new THREE.Group()
  const wheels = new THREE.Group()
  const powerUnit = new THREE.Group()
  const bodywork = new THREE.Group()
  const hubs = []
  careerCar.add(chassis, wheels, powerUnit, bodywork)

  // 1. Chassis: floor, survival cell, nose and cockpit
  const floorPlate = part(chassis)
  plate(floorPlate, [[-0.45, 2.1], [0.45, 2.1], [1.35, 0.9], [1.4, -1.6], [0.75, -2.9], [-0.75, -2.9], [-1.4, -1.6], [-1.35, 0.9]], 0.08, -0.3, carbon)
  for (const x of [-0.45, -0.15, 0.15, 0.45]) fin(floorPlate, [[-3.3, -0.12], [-2.6, -0.24], [-2.6, -0.36], [-3.3, -0.3]], x, carbon, 0.04)

  const tub = part(chassis)
  loft(tub, [[-1.2, 0.5, 0.28, 0.06], [-0.3, 0.56, 0.3, 0.08], [0.9, 0.52, 0.3, 0.1], [1.7, 0.4, 0.27, 0.12]], carbon)

  const nose = part(chassis)
  loft(nose, [[1.7, 0.4, 0.27, 0.12], [2.6, 0.29, 0.21, 0.11], [3.6, 0.2, 0.14, 0.02], [4.45, 0.13, 0.08, -0.1], [4.72, 0.05, 0.035, -0.14]], paint)
  tube(nose, [[0, 0.41, 1.7], [0, 0.33, 2.6], [0, 0.17, 3.6], [0, -0.015, 4.45]], 0.022, gold)

  const cockpit = part(chassis)
  add(cockpit, new THREE.TorusGeometry(0.16, 0.03, 10, 32), carbon, [0, 0.55, 0.62], [-0.35, 0, 0])
  add(cockpit, new THREE.BoxGeometry(0.22, 0.09, 0.04), gold, [0, 0.55, 0.62], [-0.35, 0, 0])

  // 2. Wheels and suspension, one corner at a time
  for (const [side, z, width] of [[-1, 2.45, 0.52], [1, 2.45, 0.52], [-1, -2.25, 0.72], [1, -2.25, 0.72]]) {
    const corner = part(wheels)
    hubs.push(makeWheel(corner, side, z, width))
    const upright = side * (1.75 - width / 2)
    const inner = side * 0.34
    for (const y of [0.3, -0.12]) {
      rod(corner, [inner, y, z + 0.45], [upright, y * 0.8, z], 0.028, metal)
      rod(corner, [inner, y, z - 0.45], [upright, y * 0.8, z], 0.028, metal)
    }
    rod(corner, [inner, 0.34, z], [upright, -0.1, z], 0.022, gold)
  }

  // 3. Power unit: V6, intake, exhausts, turbo, radiators and gearbox
  const engine = part(powerUnit)
  add(engine, new THREE.BoxGeometry(0.62, 0.42, 1.15), metal, [0, 0.18, -1.75])
  for (const side of [-1, 1]) {
    add(engine, new THREE.BoxGeometry(0.3, 0.26, 1.1), carbon, [side * 0.29, 0.45, -1.75], [0, 0, -side * 0.55])
    add(engine, new THREE.BoxGeometry(0.2, 0.08, 1.0), gold, [side * 0.38, 0.59, -1.75], [0, 0, -side * 0.55])
  }

  const intake = part(powerUnit)
  add(intake, new THREE.CapsuleGeometry(0.17, 0.75, 8, 20), metal, [0, 0.72, -1.7], [Math.PI / 2, 0, 0])
  for (const z of [-2.05, -1.7, -1.35]) add(intake, new THREE.TorusGeometry(0.18, 0.022, 8, 32), gold, [0, 0.72, z])

  for (const side of [-1, 1]) {
    const exhaust = part(powerUnit)
    for (const z of [-1.35, -1.75, -2.15]) {
      tube(exhaust, [[side * 0.4, 0.4, z], [side * 0.72, 0.3, z - 0.1], [side * 0.55, 0.22, -2.55], [side * 0.14, 0.42, -2.9]], 0.05, gold)
    }
    const radiator = part(powerUnit)
    add(radiator, new THREE.BoxGeometry(0.55, 0.4, 0.09), metal, [side * 0.9, 0.08, -0.35], [-0.5, side * 0.3, 0])
    tube(radiator, [[side * 0.85, 0.2, -0.45], [side * 0.6, 0.45, -0.95], [side * 0.3, 0.45, -1.3]], 0.04, carbon)
  }

  const rear = part(powerUnit)
  add(rear, new THREE.TorusGeometry(0.17, 0.085, 16, 32), metal, [0, 0.45, -2.6])
  loft(rear, [[-3.15, 0.14, 0.13, 0.1], [-2.35, 0.27, 0.22, 0.14]], carbon)
  add(rear, new THREE.CylinderGeometry(0.11, 0.11, 0.35, 24, 1, true), metal, [0, 0.42, -3.0], [Math.PI / 2, 0, 0])

  // 4. Bodywork: sidepods, engine cover, halo, driver and wings
  for (const side of [-1, 1]) {
    const pod = part(bodywork)
    loft(pod, [[-2.0, 0.14, 0.1, -0.08], [-1.2, 0.3, 0.19, 0.02], [-0.3, 0.4, 0.27, 0.11], [0.6, 0.36, 0.25, 0.14]], paint, side * 0.9)
    add(pod, new THREE.BoxGeometry(0.52, 0.3, 0.03), carbon, [side * 0.9, 0.14, 0.62])
    tube(pod, [[side * 1.22, 0.16, 0.55], [side * 1.28, 0.14, -0.3], [side * 1.12, 0.05, -1.2], [side * 1.0, -0.06, -1.95]], 0.022, gold)

    const mirror = part(bodywork)
    rod(mirror, [side * 0.5, 0.36, 1.05], [side * 0.86, 0.55, 0.98], 0.018, carbon)
    add(mirror, new THREE.BoxGeometry(0.24, 0.12, 0.1), paint, [side * 0.92, 0.57, 0.97])
  }

  const cover = part(bodywork)
  loft(cover, [[-3.0, 0.03, 0.07, 0.62], [-2.0, 0.12, 0.13, 0.86], [-1.0, 0.25, 0.22, 0.95], [-0.4, 0.22, 0.24, 0.98]], paint)
  add(cover, new THREE.TorusGeometry(0.15, 0.04, 12, 32), carbon, [0, 1.0, -0.38])
  fin(cover, [[-3.0, 0.68], [-1.6, 1.02], [-2.2, 1.25], [-2.85, 1.0]], 0, carbon, 0.035)

  const driver = part(bodywork)
  add(driver, new THREE.SphereGeometry(0.24, 32, 24), ivory, [0, 0.62, 0.1])
  add(driver, new THREE.SphereGeometry(0.246, 32, 8, 0, Math.PI, Math.PI * 0.4, Math.PI * 0.18), carbon, [0, 0.62, 0.1])
  add(driver, new THREE.TorusGeometry(0.235, 0.022, 8, 40), paint, [0, 0.72, 0.1], [Math.PI / 2, 0, 0])

  const halo = part(bodywork)
  tube(halo, [[-0.45, 0.45, -0.25], [-0.44, 0.85, 0.3], [0, 0.93, 0.85], [0.44, 0.85, 0.3], [0.45, 0.45, -0.25]], 0.05, carbon)
  rod(halo, [0, 0.35, 1.1], [0, 0.92, 0.85], 0.04, carbon)

  const frontWing = part(bodywork)
  for (const [z, y, depth, material] of [[4.55, -0.42, 0.34, carbon], [4.28, -0.32, 0.24, paint], [4.07, -0.21, 0.19, paint]]) {
    plate(frontWing, [[-1.95, z - 0.4], [0, z], [1.95, z - 0.4], [1.95, z - 0.4 + depth], [0, z + depth], [-1.95, z - 0.4 + depth]], 0.045, y, material)
  }
  for (const side of [-1, 1]) {
    fin(frontWing, [[3.55, -0.48], [4.85, -0.48], [4.7, -0.25], [4.0, 0.02], [3.6, -0.02]], side * 1.97, paint)
    fin(frontWing, [[4.35, -0.4], [4.65, -0.4], [4.55, -0.12], [4.35, -0.12]], side * 0.11, carbon, 0.04)
  }

  const rearWing = part(bodywork)
  add(rearWing, new THREE.BoxGeometry(2.9, 0.07, 0.62), carbon, [0, 1.2, -3.3], [0.12, 0, 0])
  add(rearWing, new THREE.BoxGeometry(2.9, 0.06, 0.34), paint, [0, 1.45, -3.55], [0.45, 0, 0])
  add(rearWing, new THREE.BoxGeometry(2.9, 0.03, 0.03), gold, [0, 1.53, -3.71])
  const decal = numberMaterial()
  for (const side of [-1, 1]) {
    fin(rearWing, [[-3.8, 0.75], [-3.15, 0.65], [-2.9, 1.3], [-3.0, 1.62], [-3.8, 1.62]], side * 1.48, paint)
    add(rearWing, new THREE.PlaneGeometry(0.55, 0.55), decal, [side * 1.52, 1.2, -3.4], [0, side * Math.PI / 2, 0])
    rod(rearWing, [side * 0.22, 0.2, -3.0], [side * 0.3, 1.2, -3.3], 0.035, metal)
  }
  add(rearWing, new THREE.BoxGeometry(0.12, 0.18, 0.05), glow, [0, 0.12, -3.19])

  return { careerCar, chassis, wheels, powerUnit, bodywork, hubs }
}
