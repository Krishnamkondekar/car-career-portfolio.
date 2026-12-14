import * as THREE from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { gsap, ScrollTrigger } from 'gsap/all'
import { buildCar } from './car.js'
import { createCarSounds } from './sound.js'
import './style.css'

gsap.registerPlugin(ScrollTrigger)

const BACKGROUND = 0x0b1426
const FLOOR_Y = -0.55
const FLOOR_RADIUS = 30

const canvas = document.querySelector('#garage-canvas')
const telemetryLabel = document.querySelector('#telemetry-label')
const telemetryFill = document.querySelector('#telemetry-fill')
const soundToggle = document.querySelector('#sound-toggle')

const scene = new THREE.Scene()
scene.background = new THREE.Color(BACKGROUND)
scene.fog = new THREE.Fog(BACKGROUND, 15, 37)

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100)

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setSize(window.innerWidth, window.innerHeight, false)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap

// Environment map: without it, metallic surfaces look flat and black
const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.5
pmrem.dispose()

// Lights
const ambientLight = new THREE.AmbientLight(0xffffff, 0.4)

const keyLight = new THREE.DirectionalLight(0xffffff, 2.5)
keyLight.position.set(5, 8, 6)
keyLight.castShadow = true
keyLight.shadow.mapSize.set(2048, 2048)
Object.assign(keyLight.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 })
keyLight.shadow.bias = -0.0005

const rimLight = new THREE.DirectionalLight(0xd0ab62, 2.5)
rimLight.position.set(-5, 3, -6)

// Soft pool of light in the centre of the floor
const spotLight = new THREE.SpotLight(0xffffff, 120, 25, Math.PI / 6, 0.9, 2)
spotLight.position.set(0, 9, 0)

scene.add(ambientLight, keyLight, rimLight, spotLight)

// Floor texture: speckled epoxy tiles, drawn in code (no image file needed)
function createFloorTexture() {
  const size = 512
  const textureCanvas = document.createElement('canvas')
  textureCanvas.width = textureCanvas.height = size
  const ctx = textureCanvas.getContext('2d')

  ctx.fillStyle = '#18243d'
  ctx.fillRect(0, 0, size, size)

  for (let i = 0; i < 9000; i++) {
    const shade = 20 + Math.random() * 35
    ctx.fillStyle = `rgba(${shade}, ${shade + 10}, ${shade + 30}, 0.5)`
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2)
  }

  // Seams between tiles
  ctx.strokeStyle = '#0a1120'
  ctx.lineWidth = 6
  ctx.strokeRect(0, 0, size, size)

  const texture = new THREE.CanvasTexture(textureCanvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(24, 24)
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy()
  return texture
}

// Mirror layer underneath
const mirror = new Reflector(new THREE.CircleGeometry(FLOOR_RADIUS, 96), {
  color: 0x777777,
  textureWidth: 1024,
  textureHeight: 1024,
  clipBias: 0.003,
})
mirror.rotation.x = -Math.PI / 2
mirror.position.y = FLOOR_Y - 0.005

// Slightly see-through tiles on top, so the reflection shows faintly
const floor = new THREE.Mesh(
  new THREE.CircleGeometry(FLOOR_RADIUS, 96),
  new THREE.MeshStandardMaterial({
    map: createFloorTexture(),
    metalness: 0.2,
    roughness: 0.4,
    transparent: true,
    opacity: 0.82,
  })
)
floor.rotation.x = -Math.PI / 2
floor.position.y = FLOOR_Y
floor.receiveShadow = true

scene.add(mirror, floor)

// Glowing rings marking the display bay
function addRing(inner, outer, color) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 128),
    new THREE.MeshBasicMaterial({ color, toneMapped: false })
  )
  ring.rotation.x = -Math.PI / 2
  ring.position.y = FLOOR_Y + 0.005
  scene.add(ring)
}
addRing(4.2, 4.27, 0xd0ab62)
addRing(4.5, 4.52, 0x5a4a2c)

// Car: raised so the tyres sit on the floor
const { careerCar, chassis, wheels, powerUnit, bodywork, hubs } = buildCar()
careerCar.position.y = 0.17
careerCar.rotation.y = -0.55
scene.add(careerCar)

// Where each stage starts from before it flies in
chassis.position.set(-7, 3, 2)
chassis.rotation.set(0.25, -0.8, 0.4)
wheels.position.set(8, 2, 0)
wheels.rotation.set(0.4, 0.8, -0.2)
powerUnit.position.set(0, 6, -8)
powerUnit.rotation.set(-0.55, 0.3, 0.25)
bodywork.position.set(0, 5, 8)
bodywork.rotation.set(0.35, -0.45, -0.2)

function positionCamera() {
  const isMobile = window.innerWidth < 760
  camera.position.set(isMobile ? 10 : 8, isMobile ? 7 : 5, isMobile ? 17 : 12)
  camera.lookAt(0, 0.6, 0)

  // Shift the car away from the cards: left on desktop, up on phones
  const { innerWidth: w, innerHeight: h } = window
  camera.setViewOffset(w, h, isMobile ? 0 : w * 0.22, isMobile ? h * 0.2 : 0, w, h)

  // Keep the fade consistent at both camera distances
  const distance = camera.position.length()
  scene.fog.near = distance
  scene.fog.far = distance + 22
}
positionCamera()

let audioContext
let sounds
let soundEnabled = false
let lastStageIndex = 0

soundToggle.addEventListener('click', async () => {
  audioContext ??= new AudioContext()
  sounds ??= createCarSounds(audioContext)
  if (audioContext.state === 'suspended') await audioContext.resume()
  soundEnabled = !soundEnabled
  soundToggle.setAttribute('aria-pressed', String(soundEnabled))
  soundToggle.textContent = soundEnabled ? 'Sound On' : 'Enable Sound'
  if (soundEnabled) sounds.play(Math.max(lastStageIndex, 0))
})

const stages = [
  { limit: 0.25, label: '01 Chassis | About' },
  { limit: 0.5, label: '02 Wheels | Education + Skills' },
  { limit: 0.75, label: '03 Power Unit | Projects' },
  { limit: 1, label: '04 Final Assembly | Contact' },
]

let assemblyTimeline
function updateTelemetry() {
  const progress = assemblyTimeline.progress()
  const stageIndex = Math.max(0, stages.findIndex((item) => progress <= item.limit))
  telemetryLabel.textContent = stages[stageIndex].label
  telemetryFill.style.transform = `scaleX(${progress})`
  if (stageIndex !== lastStageIndex) {
    if (soundEnabled) sounds.play(stageIndex)
    lastStageIndex = stageIndex
  }
}

assemblyTimeline = gsap.timeline({
  defaults: { duration: 1, ease: 'power2.inOut' },
  onUpdate: updateTelemetry,
  scrollTrigger: {
    trigger: '.story',
    start: 'top top',
    end: () => `+=${window.innerHeight * 4}`,
    scrub: 1,
    pin: '.stage',
    anticipatePin: 1,
  },
})

assemblyTimeline
  .to(chassis.position, { x: 0, y: 0, z: 0 }, 0)
  .to(chassis.rotation, { x: 0, y: 0, z: 0 }, 0)
  .to('.career-panel--about', { autoAlpha: 0, y: -24, duration: 0.2 }, 0.8)
  .to(wheels.position, { x: 0, y: 0, z: 0 }, 1)
  .to(wheels.rotation, { x: 0, y: 0, z: 0 }, 1)
  .to('.career-panel--learning', { autoAlpha: 1, y: 0, duration: 0.2 }, 1)
  .to('.career-panel--learning', { autoAlpha: 0, y: -24, duration: 0.2 }, 1.8)
  .to(powerUnit.position, { x: 0, y: 0, z: 0 }, 2)
  .to(powerUnit.rotation, { x: 0, y: 0, z: 0 }, 2)
  .to('.career-panel--work', { autoAlpha: 1, y: 0, duration: 0.2 }, 2)
  .to('.career-panel--work', { autoAlpha: 0, y: -24, duration: 0.2 }, 2.8)
  .to(bodywork.position, { x: 0, y: 0, z: 0 }, 3)
  .to(bodywork.rotation, { x: 0, y: 0, z: 0 }, 3)
  .to(careerCar.rotation, { y: 0.2 }, 3)
  .to('.career-panel--contact', { autoAlpha: 1, y: 0, duration: 0.25 }, 3.8)

// Within each stage, the sub-assemblies also arrive one after another
;[chassis, wheels, powerUnit, bodywork].forEach((group, stage) => {
  group.children.forEach((piece, i) => {
    const angle = i * 2.4 // spreads the pieces in different directions
    assemblyTimeline.from(
      piece.position,
      { x: Math.cos(angle) * 2.5, y: 1 + (i % 3) * 0.7, z: Math.sin(angle) * 2.5, duration: 0.65, ease: 'back.out(1.2)' },
      stage + (i / group.children.length) * 0.35
    )
  })
})

// Wheels spin as they lock on, and again for the finish
hubs.forEach((hub) => {
  assemblyTimeline.to(hub.rotation, { x: Math.PI * 4 }, 1)
  assemblyTimeline.to(hub.rotation, { x: Math.PI * 8, ease: 'power2.in' }, 3)
})

renderer.setAnimationLoop(() => {
  renderer.render(scene, camera)
})

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight, false)
  positionCamera()
  ScrollTrigger.refresh()
})