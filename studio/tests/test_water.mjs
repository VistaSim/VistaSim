// Run with Node 22+. Use the same Three.js build as the Studio renderer.
import assert from 'node:assert/strict'
import * as T from '../vistasim_studio/web/vendor/build/three.module.min.js'
import { bindWater } from '../vistasim_studio/web/src/water.js'

const scene=new T.Scene()
const tap={kind:'faucet',origin:[0,0,.2],jets:[[0,0,.2]],speed:1,capacity:6}
const cup={rim:[0,0,.1],origin:[0,0,.05],radius:.04,height:.09,body:'cup'}
const plumbing={gravity:[0,0,-9.81],outlets:{tap},vessels:{cup}}
const update=bindWater(T,scene,[],{plumbing,models:{}})
let hits=0
function step(i,angle=0) {
  const pose=[0,0,.05,Math.cos(angle/2),0,Math.sin(angle/2),0]
  const state={time:i*.02,objects:{cup:pose},water:{
    tap:{litres:Math.min(100,i)*.002,origin:tap.origin,direction:[0,0,-1],temperature_c:i<=50?15:55},
  }}
  update(state)
  assert.ok(Math.abs(state.hydraulics.error_l)<1e-9)
  hits=state.hydraulics.hits
  return state.hydraulics
}
for(let i=0;i<115;i++) step(i)
const full=step(115).contents.cup
assert.equal(hits,100)
assert.ok(Math.abs(full.litres-.2)<1e-8)
assert.ok(Math.abs(full.temperature_c-35)<1e-8)
assert.ok(scene.getObjectByName('contents/cup').visible)
assert.ok(!scene.getObjectByName('water/tap').material.isMeshStandardMaterial)
for(let i=116;i<145;i++) step(i,.8)
const vertices=scene.getObjectByName('contents/cup').geometry.attributes.position
for(let j=1;j<vertices.count;j++) assert.ok(Math.abs(vertices.getZ(j)-vertices.getZ(0))<1e-6)
assert.ok(step(145,1.7).spilling)
for(let i=146;i<300;i++) step(i,1.7)
const end=step(300,1.7)
assert.ok(end.contents.cup.litres<1e-9)
assert.ok(Math.abs(end.escaped_l-.2)<1e-8)
assert.equal(step(0).supplied_l,0)
assert.equal(scene.getObjectByName('contents/cup').visible,false)
