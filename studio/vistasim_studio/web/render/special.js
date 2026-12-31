import * as T from 'three'

const up = new T.Vector3(0, 0, 1)
const mirrorName = /(?:^|[^a-z])mirror(?:$|[^a-z])/i
const trim = /(?:^|[^a-z])(frame|rail|stile|trim|rim|handle|hinge|border)(?:$|[^a-z])/i

// Positions are baked in world axes relative to the link. The panel manifest
// uses asset-local axes. Only infer a vertical, thin, polished sheet facing in.
function inferNormal(mesh, asset, floor) {
  const { metalness, roughness } = mesh.material
  if (!(metalness >= 0.9 && roughness <= 0.12) || trim.test(mesh.userData.part) || !floor) return
  const yaw = asset.yaw || 0
  const points = mesh.geometry.getAttribute('position')
  const v = new T.Vector3()
  const box = new T.Box3()
  for (let i = 0; i < points.count; i++)
    box.expandByPoint(v.fromBufferAttribute(points, i).applyAxisAngle(up, -yaw))
  const size = box.getSize(v)
  const axis = size.x < size.y ? 'x' : 'y'
  const span = Math.min(Math.max(size.x, size.y), size.z)
  if (span < 0.1 || size[axis] > 0.06 * span) return
  const center = box.getCenter(v).applyAxisAngle(up, yaw).add(mesh.parent.position)
  const inside = new T.Vector3(...floor.at).sub(center).applyAxisAngle(up, -yaw)
  if (!(Math.abs(inside[axis]) > 0.1)) return
  const normal = new T.Vector3()
  normal[axis] = Math.sign(inside[axis])
  return normal.toArray()
}

// Inspect the resolved mesh materials, never rewrite a signed scene. A mixed
// owner (e.g. a mirrored cabinet) may still have editable wooden parts.
export function prepareSurfaces(doc, meshes) {
  const panels = []
  const issues = []
  const review = []
  const owners = new Map()
  const floor = Object.values(doc.assets)
    .filter((a) => a.kind === 'floor' && a.at && a.size)
    .sort((a, b) => b.size[0] * b.size[1] - a.size[0] * a.size[1])[0]
  for (const mesh of meshes) {
    const { owner, part, opticalKind } = mesh.userData
    const asset = doc.assets[owner]
    if (opticalKind === 'mirror' || mirrorName.test(asset.kind) || mirrorName.test(owner) || mirrorName.test(part)) {
      if (!owners.has(owner)) owners.set(owner, [])
      owners.get(owner).push(mesh)
    }
    if (opticalKind === 'reflective') mesh.userData.optical = 'reflective'
    if (opticalKind === 'glass' && !mesh.material.transparent)
      issues.push({ owner, part, reason: 'invalid_transmission' })
    if (mesh.material.transparent) {
      mesh.userData.optical = 'transmissive'
      mesh.castShadow = false
    } else if (
      /(?:^|[_. -])(glass|glazing|pane)(?:[_. -]\d+)?$/i.test(part) ||
      (asset.kind === 'glass' && !trim.test(part))
    ) {
      // A name alone cannot distinguish deliberate frosted/backed panes.
      review.push({ owner, part, reason: 'opaque_glass_name' })
    }
  }
  function register(panel, inferred) {
    const { owner, part, normal } = panel ?? {}
    const sameName = meshes.filter((m) => m.userData.owner === owner && m.userData.part === part)
    const tagged = sameName.filter((m) => m.userData.opticalKind === 'mirror')
    const matches = tagged.length ? tagged : sameName
    if (
      matches.length !== 1 ||
      matches[0].userData.optical === 'mirror' ||
      !Array.isArray(normal) ||
      normal.length !== 3 ||
      !normal.every(Number.isFinite) ||
      Math.hypot(...normal) < 1e-6
    ) {
      issues.push({ owner, part, reason: 'invalid_mirror_panel' })
      return
    }
    matches[0].userData.optical = 'mirror'
    const binding = { owner, part, normal, inferred }
    if (sameName.length > 1) binding.index = meshes.indexOf(matches[0])
    panels.push(binding)
  }
  // Explicit manifests, including an empty list, are authoritative.
  if (!Array.isArray(doc.mirror_panels ?? [])) issues.push({ reason: 'invalid_mirror_manifest' })
  else for (const panel of doc.mirror_panels ?? []) register(panel, false)
  for (const [owner, candidates] of owners) {
    if (panels.some((panel) => panel.owner === owner)) continue
    const rows = candidates
      .map((mesh) => ({
        owner,
        part: mesh.userData.part,
        normal: inferNormal(mesh, doc.assets[owner], floor),
      }))
      .filter((row) => row.normal)
    if (doc.mirror_panels == null && rows.length === 1) register(rows[0], true)
    else issues.push({ owner, reason: 'unresolved_mirror', candidates: rows.map((r) => r.part) })
  }
  return { panels, issues, review }
}

export function checkSurfaces(room) {
  if (!room.optics) return { passed: true, mode: 'legacy' }
  const { panels, review } = room.optics
  const issues = [...room.optics.issues]
  let transmissive = 0
  if (room.mirrors.length !== panels.length) issues.push({ reason: 'mirror_count' })
  for (const mesh of room.surfaces) {
    const { optical, owner, part, original } = mesh.userData
    const mat = mesh.material
    if (optical === 'mirror' && mat !== original)
      issues.push({ owner, part, reason: 'mirror_overridden' })
    if (optical === 'transmissive') {
      transmissive++
      if (!mat.transparent || !(mat.opacity > 0 && mat.opacity < 1) || mat.depthWrite || mesh.castShadow)
        issues.push({ owner, part, reason: 'invalid_transmission' })
    }
  }
  return { passed: !issues.length, panels, transmissive, issues, review }
}
