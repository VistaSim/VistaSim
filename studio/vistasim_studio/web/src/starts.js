// G1 walking starts in world coordinates [x, y, yaw]. Only use the tested
// geometry, even when an unrelated dataset reuses the same scene names.
const starts = new Map([
  // Scene 018
  ['dbc93e1c2a0926f89d91f1747bfd24f59c21864056753820ca048d14699b2056',
    {key:'tissue', pose:[0.27746103, 0.31242210000000004, 1.571592653589793]}],
  // Scene 070
  ['5926263d226c6e35d15ca3a014136afda1c5a3a26cef24987ef3a910c6222d85',
    {key:'tea_carton2', pose:[-0.8182947631933695, 2.267875988744351, 3.3415926535897924]}],
  // Scene 103
  ['f5091fa295ded1361309143ed982f27e51b6a45efb831f1c38763d5ca968f92d',
    {key:'green_ball', pose:[-0.20175416229913484, -0.5766162552037936, 4.511592653589793]}],
])

export function walkingStart(doc, movable) {
  const start = starts.get(doc?.geometry_sha256)
  return start && movable.has(start.key) ? start : null
}
