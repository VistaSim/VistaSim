import { planarMirror } from './mirror.js'
import { prepareSurfaces } from './special.js'
import { lighting, appearance } from './lighting.js'
import * as T from 'three'
import { studio } from './cad.js'
import { OrbitControls } from '/vendor/examples/jsm/controls/OrbitControls.js'

export class Room {
  constructor(canvas) {
    this.canvas = canvas
    this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: false,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.setSize(640, 480, false)
    this.scene = new T.Scene()
    this.scene.background = new T.Color(0xd6dedf)
    this.eye = new T.PerspectiveCamera((2 * Math.atan(240 / 365) * 180) / Math.PI, 640 / 480, 0.012, 24)
    this.orbit = new T.PerspectiveCamera(49, 1, 0.022, 36)
    this.orbit.up.set(0, 0, 1)
    this.controls = new OrbitControls(this.orbit, canvas)
  }
  async load(key) {
    const base = '/designs/' + key + '/'
    const root = base + 'p21/'
    const loader = new T.TextureLoader()
    const get = async (url, format) => {
      const r = await fetch(url)
      if (!r.ok) throw Error('Missing room data: ' + url)
      return r[format]()
    }
    const [doc,raw,interiors] = await Promise.all([
      get(root + 'scene.json', 'json'),
      get(base + 'geometry.bin', 'arrayBuffer'),
      get(root + 'interiors.bin', 'arrayBuffer'),
    ])
    if (doc.physics_version !== '2.1') throw Error('Expected physics version 2.1')
    const offsets = new Map()
    const parts = doc.geom.map((part) => {
      const link = doc.assets[part.owner].links[part.link]
      const index = offsets.get(link) || 0
      offsets.set(link, index + 1)
      const slot = link.surface_slots?.[index]
      return slot?.atlas === part.atlas ? { ...part, pbr: slot.pbr, opticalKind: slot.optical } : part
    })
    const used = new Set(parts.filter((part) => !part.pbr?.solid).map((part) => part.atlas))
    const mats = await Promise.all(
      Array.from({ length: doc.atlas_count }, async (_, i) => {
        if (!used.has(i)) return null
        const t = await loader.loadAsync(base + 'atlas' + i + '.jpg')
        t.colorSpace = T.SRGBColorSpace
        t.anisotropy = 4
        if (doc.baked_atlases?.includes(i))
          return new T.MeshBasicMaterial({ map: t, side: T.DoubleSide })
        return new T.MeshStandardMaterial({
          map: t,
          side: T.DoubleSide,
          roughness: 0.82,
          metalness: 0.015,
          envMapIntensity: 0.58,
        })
      }),
    )
    mats[-1] = new T.MeshPhongMaterial({
      color: 0xc1e2eb,
      specular: 0xffffff,
      opacity: 0.28,
      transparent: true,
      shininess: 35,
      side: T.DoubleSide,
      depthWrite: false,
    })
    this.doc = doc
    this.materials = mats
    this.light = studio(this.scene, this.renderer)
    this.roots = Object.create(null)
    this.surfaces = []
    const finishes = new Map()
    for (const m of parts) {
      const k = m.link === 'base' ? m.owner : m.owner + '/' + m.link
      let g = this.roots[k]
      if (!g) {
        g = this.roots[k] = new T.Group()
        g.name = k
        g.position.fromArray(doc.assets[m.owner].links[m.link].origin)
        this.scene.add(g)
      }
      const arr = new T.InterleavedBuffer(
        new Float32Array(m.buffer ? interiors : raw, m.offset, m.n * 8), 8,
      )
      const geo = new T.BufferGeometry()
      for (let [name, n, at] of [
        ['position', 3, 0],
        ['normal', 3, 3],
        ['uv', 2, 6],
      ])
        geo.setAttribute(name, new T.InterleavedBufferAttribute(arr, n, at))
      const p = m.pbr
      let material = mats[m.atlas]
      if (p) {
        const key = [m.atlas, JSON.stringify(p)].join('|')
        if (!finishes.has(key)) {
          finishes.set(
            key,
            new T.MeshStandardMaterial({
              side: T.DoubleSide,
              map: p.solid ? null : material.map,
              color: new T.Color(...p.base_color_factor),
              roughness: p.roughness,
              metalness: p.metalness,
              envMapIntensity: 0.58,
            }),
          )
        }
        material = finishes.get(key)
      }
      const mesh = new T.Mesh(geo, material)
      mesh.userData = { key: k, owner: m.owner, part: m.name, opticalKind: m.opticalKind }
      mesh.receiveShadow = true
      mesh.castShadow = !['wall', 'window', 'ceiling', 'floor', 'blind'].includes(doc.assets[m.owner].kind)
      const finish = doc.kitchen_service?.materials[m.name]
      if (finish) {
        mesh.material = new T.MeshStandardMaterial({
          map: mats[m.atlas]?.map,
          side: T.DoubleSide,
          ...finish,
          roughness: m.owner === 'fridge' ? Math.max(0.57, finish.roughness) : finish.roughness,
        })
      }
      geo.computeBoundingSphere()
      g.add(mesh)
      this.surfaces.push(mesh)
    }
    this.optics = prepareSurfaces(doc, this.surfaces)
    for (const mesh of this.surfaces) {
      mesh.userData.original = mesh.material
      const style = doc.assets[mesh.userData.owner].appearance
      if (style) appearance(mesh, style)
    }
    const panels = this.optics?.panels ?? doc.mirror_panels ?? []
    this.mirrors = []
    for (const panel of panels) this.mirrors.push(planarMirror(this, panel))
    this.roomId = 'workspace'
    this.version = '2.1'
    this.assetBase = base
    this.light.fit(this.surfaces)
    lighting(this, doc.lighting)
    return this
  }
  render(camera, stylePass = null) {
    if (!stylePass && this.render107Enabled) stylePass = this.render107
    const panels = this.mirrors.map((mirror) => mirror.capture(camera, stylePass)).filter(Boolean)
    try {
      for (const { mesh, material } of panels) mesh.material = material
      if (stylePass) stylePass(this, camera, () => this.renderer.render(this.scene, camera))
      else this.renderer.render(this.scene, camera)
    } finally {
      for (const { mesh } of panels) mesh.material = mesh.userData.original
    }
  }
}
