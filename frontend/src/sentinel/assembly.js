import * as T from 'three'
import { plateBatch } from './stamp'
import { attachDrive, attachSpindle, detailShell } from './mechanics'
import {
  alloyFactory
} from './alloy'

export const distance = 2450
const D = distance,
  tau = Math.PI * 2,
  pi = Math.PI
const warm = [1, .4, .07],
  cold = [.11, .83, 1]
const V = (...a) => new T.Vector3(...a)
// Plates are laid out on a 1672 x 940 drafting plane. Correct for their
// individual depths when moving a vertex from the drawing to the assembly.
export function assemble(scene, pass, light, brightness) {
  const metal = alloyFactory(light, brightness, pass.studio)
  const plates = plateBatch(D)
  const head = group(scene)
  const at = (x, y, z = 0) => V((x - 836) * (1 - z / D), (470 - y) * (1 - z / D), z)

  function group(parent) {
    const g = new T.Group();
    parent.add(g);
    return g
  }
  const navy = metal([.046, .065, .097], .27, .46),
    blue = metal([.087, .105, .137], .31, .56)
  const steel = metal([.213, .214, .198], .18, .86),
    bright = metal([.39, .39, .35], .13, 1.06)
  const bronze = metal([.36, .213, .082], .21, .77),
    dark = metal([.03, .043, .065], .32, .34)
  const ink = metal([.014, .018, .026], .43, .16)
  const lacquer = metal([.25, .016, .037], .14, .61)
  const gold = metal([.41, .338, .195], .16, .93)
  const shade = new T.MeshBasicMaterial({
      color: 0x030506
    }),
    paint = (color) => new T.MeshBasicMaterial({
      color
    })
  const batch = new Map()

  function mesh(p, g, m) {
    const obj = new T.Mesh(g, m)
    p.add(obj)
    return obj
  }

  function repeated(p, g, m) {
    const el = new T.Object3D()
    let buckets = batch.get(p)
    if (!buckets) {
      buckets = new Map();
      batch.set(p, buckets)
    }
    const key = g.id + '/' + m.id
    if (!buckets.has(key)) buckets.set(key, {
      g,
      m,
      objs: []
    })
    buckets.get(key).objs.push(el)
    return el
  }

  function bake() {
    for (const [p, buckets] of batch) {
      for (const {
          g,
          m,
          objs
        }
        of buckets.values()) {
        const obj = new T.InstancedMesh(g, m, objs.length)
        objs.forEach((o, i) => {
          o.updateMatrix();
          obj.setMatrixAt(i, o.matrix)
        })
        p.add(obj)
      }
    }
    batch.clear()
  }
  const cube = new T.BoxGeometry(),
    cylinder = new T.CylinderGeometry(1, 1, 1, 46),
    hex = new T.CylinderGeometry(1, 1, 1, 6)
  const rod = (p, a, b, r, m, geo = cylinder) => {
    const vec = b.clone().sub(a),
      o = repeated(p, geo, m)
    o.scale.set(r, vec.length(), r);
    o.position.lerpVectors(a, b, .5)
    o.quaternion.setFromUnitVectors(V(0, 1, 0), vec.normalize())
    return o
  }
  const box = (p, x, y, z, w, h, d, m, a = 0) => {
    const o = repeated(p, cube, m);
    o.scale.set(w, h, d);
    o.rotation.z = a;
    o.position.set(x, y, z);
    return o
  }

  function pin(p, x, y, z, r) {
    const v = at(x, y, z)
    for (const [rr, d, m, g] of [[1.22, 1, shade], [1, 2.6, steel], [.78, 3.3, dark], [.45, 3.6, shade, hex]]) {
      rod(p, v.clone().add(V(0, 0, -6)), v.clone().add(V(0, 0, d)), r * rr, m, g)
    }
  }

  function plate(p, xy, z, m = navy, tilt = 0, rise = 0, depth = 38, b = 2.4, side = steel) {
    plates.plate(p, xy, z, m, tilt, rise, depth, b, side)
  }

  function pipe(p, points, r, m) {
    const path = new T.CatmullRomCurve3(points.map(q => at(...q)))
    mesh(p, new T.TubeGeometry(path, 32, r, 14, false), m)
    return path
  }

  function piston(p, A, B, r) {
    const a = at(...A),
      b = at(...B)
    const cross = t => a.clone().lerp(b, t)
    rod(p, a, b, r * .55, bright)
    for (const [t, u, w, m] of [[0, .11, 1.24, ink], [.12, .15, 1, bronze], [.15, .4, 1.04, steel], [.398, .43, 1.11, ink], [.43, .46, 1.04, bronze], [.48, .52, .84, dark], [.8, .84, .88, bronze], [.84, 1, 1.06, dark]]) {
      rod(p, cross(t), cross(u), r * w, m)
    }
  }

  function ring(p, r, t, z, m) {
    const o = mesh(p, new T.TorusGeometry(r, t, 10, 100), m);
    o.position.z = z;
    return o
  }

  function collar(p, inner, outer, z, len, m) {
    const profile = [[inner, -len], [outer, -len], [outer, -2], [outer - 2, 0], [inner + 1.8, 0], [inner, -2], [inner, -len]]
    const g = new T.LatheGeometry(profile.map(q => new T.Vector2(...q)), 112)
    const a = mesh(p, g, m)
    a.rotation.x = pi / 2;
    a.position.z = z
    return a
  }

  function ticks(p, n, r, z, w, h, d, m, offset = 0) {
    for (let j = 0; j < n; j++) {
      const a = j * tau / n + offset
      box(p, -Math.sin(a) * r, Math.cos(a) * r, z, w, h, d, m, a)
    }
  }
  const optics = []

  function eye(i) {
    const rgb = i ? warm : cold
    const back = group(head),
      center = at(i ? 1200 : 472, 361, 0)
    back.position.copy(center)
    const iris = group(back)
    const c = new T.Color(...rgb)
    const neon = paint(0xffffff),
      fibre = paint(0xffffff)
    const lensBody = metal(rgb.map(x => .105 * x + .023), .23, .5)
    for (const [a, b, z, m] of [[183, 214, -81, ink], [165, 187, -58, dark], [160, 167, -51, steel], [146, 157, -34, dark], [130, 147, -22, steel], [126, 131, -19, bronze], [121, 127, -18, ink]]) {
      collar(back, a, b, z, 68, m)
    }
    const gear = group(back)
    ticks(gear, 104, 154, -29, 5.8, 8, 18, steel)
    ticks(gear, 52, 143, -19, 1.2, 8, 3, ink)
    const inner = group(iris)
    collar(iris, 106, 122, 4, 64, dark)
    ring(iris, 116, 3.6, 3, bright)
    ring(iris, 109, 1.6, 6, bronze)
    collar(iris, 76, 107, 0, 32, lensBody)
    ticks(inner, 168, 93, 1, 1.4, 14, 4, neon)
    ticks(inner, 48, 94, 3, 2.2, 24, 3, fibre)
    ticks(inner, 24, 95, 4, 4, 9, 3, fibre)
    ring(iris, 79, 1.9, 5, neon)
    ring(iris, 103, .92, 4, neon)
    ring(iris, 76, 2.1, 6, steel)
    const core = paint(0xbbb3ff)
    const pupil = group(iris)
    ring(pupil, 26, 2, 0, core)
    ring(pupil, 22, .9, -1, fibre)
    ring(pupil, 31, .8, -3, bright)
    ticks(pupil, 48, 28, -1, .55, 3, 1, neon)
    ticks(pupil, 36, 38, -3, 1.1, 12, 1, core, .051)
    ring(pupil, 42, .69, -2, steel)
    ring(pupil, 38, .42, -1, core)
    for (let j = 0; j < 12; j++) {
      const a = j * tau / 12
      const x = Math.cos(a) * 139,
        y = Math.sin(a) * 139
      rod(gear, V(x, y, -24), V(x, y, -15), 4.8, bright, hex)
      rod(gear, V(x, y, -20), V(x, y, -14), 2.4, ink, hex)
    }
    const blades = []
    const blade = new T.Shape()
    blade.moveTo(0, 0);
    blade.quadraticCurveTo(-6, 49, -64, 40)
    blade.lineTo(-68, 24);
    blade.lineTo(-68, 7);
    blade.quadraticCurveTo(-37, 13, -8, -16);
    blade.lineTo(0, 0)
    const bladeGeo = new T.ExtrudeGeometry(blade, {
      depth: 1,
      bevelSize: .48,
      bevelThickness: .57,
      bevelSegments: 1,
      curveSegments: 10
    })
    for (let j = 0; j < 16; j++) {
      const pivot = group(iris)
      pivot.rotation.z = tau * j / 16
      const leaf = mesh(pivot, bladeGeo, [j % 2 ? lensBody : dark, ink])
      leaf.position.set(89, 0, -6)
      leaf.rotation.x = .084
      blades.push(leaf)
    }
    collar(iris, 32, 88, -22, 16, lensBody)
    const throat = group(iris)
    for (let n = 0; n < 9; n++) {
      ring(throat, 46 + n * 3.8, 2.1, -38 - n * 23, n % 3 === 1 ? bronze : steel)
      ticks(throat, 28, 54 + n * 4, -43 - n * 23, 2.2, 6, 18, n % 2 ? dark : neon)
    }
    const glass = pass.lensMaterial(c)
    const lens = mesh(iris, new T.SphereGeometry(1, 80, 32, 0, tau, 0, pi / 2).rotateX(pi / 2), glass)
    lens.scale.set(109, 109, 23);
    lens.position.z = 8;
    lens.layers.set(1)

    const pick = mesh(back, new T.SphereGeometry(1, 30, 20), new T.MeshBasicMaterial({
      visible: false
    }))
    pick.visible = false
    pick.scale.set(211, 163, 37);
    pick.position.z = 43
    const beacon = group(iris)
    beacon.position.set(0, -94, 12)
    optics.push({
      back,
      pupil,
      core,
      iris,
      center,
      gear,
      inner,
      neon,
      fibre,
      lens,
      throat,
      blades,
      pick,
      beacon,
      tone: c,
      amount: 0
    })
  }
  eye(0);
  eye(1)
  const brows = [],
    lids = []

  const movement = []
  const tools = {group, at, plate, box, rod, piston, pipe, pin, ticks, collar, ring,
    hex, navy, steel, bright, bronze, dark, ink}

  function helmet(s) {
    const p = group(head)
    p.scale.x = s
    const brow = group(p),
      lid = group(p)
    const outer = s === 1 ? navy : lacquer,
      trim = s === 1 ? steel : gold
    lids.push(lid)
    brows.push(brow)
    // Recesses and the three lines of hydraulic support below the eye.
    plate(p, [[-240, -300], [835, -300], [835, 1330], [-240, 1330]], -377, ink, 0, 0, 80)
    for (let j = 0; j < 7; j++) {
      piston(p, [55 + 26 * j, 180, -125], [171 + 19 * j, 579, -130], 9)
    }
    for (let j = 0; j < 3; j++) {
      pipe(p, [[85 + j * 17, 92, -85], [180 + j * 18, 400, -67], [303 + j * 18, 491, -44], [484 + j * 12, 535, -64], [642 + j * 8, 477, -51]], 8 - j, j === 0 ? steel : dark)
    }
    const drive = attachDrive(p, brow, tools)
    const spindle = attachSpindle(p, tools)
    movement.push(() => {
      drive()
      spindle((brow.position.y - lid.position.y) * .011)
    })
    piston(p, [716, 419, -59], [653, 693, 15], 13)
    piston(p, [577, 511, -45], [537, 639, -39], 14)
    piston(p, [556, -130, 20], [649, 245, 18], 21)
    piston(p, [725, -93, -13], [751, 286, 20], 17)
    for (let i = 0; i < 11; i++) {
      const a = at(583 - i * 3.1, 515 + i * 10, -25)
      box(p, a.x, a.y, a.z, 24, 5, 28, bronze, .34)
    }
    pipe(p, [[0, 28, -82], [125, 92, -72], [180, 173, -74], [285, 190, -73]], 15, dark)
    const hose = pipe(p, [[30, 480, -120], [51, 695, 4], [157, 957, -9], [178, 1250, -122]], 25, ink)
    for (let j = 0; j < 87; j++) {
      let a = hose.getPoint(j / 88),
        b = hose.getPoint((j + .66) / 88)
      rod(p, a, b, 26, j % 9 === 8 ? bronze : dark)
    }
    detailShell(p, brow, lid, outer, trim, tools)
    // Forehead armour with separate chamfer faces, vents and swept temple shield.
    plate(p, [[-190, -283], [611, -229], [711, 138], [674, 265], [283, 150], [-210, 224]], 8, dark, .20, .01)
    plate(p, [[-175, -260], [387, -197], [333, 2], [163, 149], [29, 108], [-200, 28]], 103, navy, .19, .07, 68, 4)
    plate(p, [[105, -196], [501, -156], [570, 97], [287, -18]], 109, steel, .12, .13, 35)
    plate(p, [[252, -108], [508, -88], [573, 94], [486, 66]], 134, blue, .11, .08)
    plate(p, [[323, 3], [535, 79], [547, 97], [352, 28]], 147, bright, .12, .11, 17, 1)
    plate(p, [[584, -254], [839, -242], [835, 44], [780, 90], [667, -11]], 143, navy, .11, -.12)
    plate(p, [[532, -97], [834, -6], [834, 202], [787, 196], [676, 95]], 174, blue, .26, .15, 68, 3)
    plate(p, [[654, 77], [760, 189], [767, 272], [685, 229]], 93, ink, .14, .04, 50, 3)
    plate(p, [[764, 193], [834, 214], [834, 288], [790, 286]], 96, steel, .26, -.02, 35)
    plate(p, [[-105, 84], [85, 178], [166, 382], [113, 470], [-105, 290]], 18, blue, .12, .21)
    plate(p, [[60, 244], [123, 374], [83, 411], [15, 279]], 45, steel, .1, .19)
    // Recessed fastener seams, relays and braided drive hoses.
    for (let j = 0; j < 4; j++) {
      const x = 684 + j * 15
      piston(p, [x, 136, -30], [x + 15, 307, -40], 5)
    }
    for (let j = 0; j < 2; j++) {
      const run = pipe(p, [[709 + j * 12, 421, -2], [702 + j * 16, 537, 0], [677 + j * 14, 618, 0], [661 + j * 12, 741, 0]], 6.5, ink)
      for (let i = 1; i < 27; i++) rod(p, run.getPoint(i / 28), run.getPoint((i + .36) / 28), 7.3, i % 9 ? dark : bronze)
    }
    // The brow is a separate articulated shell, suspended in front of the lens.
    plate(brow, [[4, 119], [188, 139], [596, 265], [694, 392], [538, 332], [284, 258], [49, 212]], 107, ink, .06, .26, 48)
    plate(brow, [[41, 81], [265, 2], [555, 129], [656, 335], [214, 180], [153, 152]], 140, navy, .11, -.09, 57, 3)
    plate(brow, [[40, 110], [161, 153], [237, 188], [654, 333], [684, 388], [370, 276], [42, 193]], 149, outer, .11, .22, 34, 2)
    plate(brow, [[162, 149], [285, 31], [557, 146], [649, 325]], 174, blue, .13, .08, 38, 2)
    plate(brow, [[563, 147], [605, 161], [686, 344], [655, 331]], 206, trim, .04, -.18, 26, 1.6)
    plate(brow, [[29, -94], [283, -44], [156, 144], [43, 105]], 140, outer, .17, .26, 37, 3)
    pin(brow, 156, 96, 155, 8)
    pin(brow, 309, 78, 175, 4.9)
    pin(brow, 537, 165, 199, 4.9)
    plate(brow, [[222, 113], [253, 82], [480, 170], [511, 205]], 199, ink, .11, .08, 22, 1, dark)
    plate(brow, [[235, 112], [254, 92], [470, 174], [485, 193]], 207, navy, .11, .09, 18, .8, dark)
    for (let j = 0; j < 4; j++) {
      const x = 263 + j * 12,
        y = 104 + j * 4.7
      plate(brow, [[x, y], [x + 5, y + 2], [x - 3, y + 11], [x - 8, y + 9]], 211, j === 0 ? bronze : steel, 0, 0, 4, .3)
    }
    plate(p, [[465, -301], [540, -300], [618, -34], [626, 36], [557, -26]], 157, dark, .15, -.05, 54)
    plate(p, [[543, -295], [621, -283], [680, -35], [625, -73]], 175, steel, .11, -.08, 49, 2)
    plate(p, [[612, -290], [834, -290], [834, -45], [776, -66], [668, -112]], 186, blue, .17, .09, 59)
    plate(p, [[670, -112], [778, -71], [834, -50], [834, -22], [747, -52]], 188, steel, .18, .04, 30, 1.6)
    plate(p, [[646, -35], [830, 10], [830, 170], [792, 161]], 226, navy, .24, .06, 39)
    pin(p, 797, 99, 254, 5)
    plate(p, [[255, -149], [287, -172], [545, -27], [574, 47]], 199, dark, .02, .16, 40, 2)
    for (let j = 0; j < 6; j++) {
      const x = 349 + j * 32,
        y = -110 + j * 19
      plate(p, [[x, y], [x + 13, y + 9], [x + 3, y + 26], [x - 10, y + 16]], 220, steel, .03, -.12, 10, .9)
    }
    // Retaining rails and nested eyebrow actuators.
    plate(brow, [[165, 210], [378, 270], [655, 338], [692, 399], [605, 387], [475, 338], [288, 274]], 118, ink, .06, .16, 37, 2)
    plate(brow, [[219, 240], [452, 314], [635, 375], [650, 389], [475, 330], [281, 264]], 149, trim, .05, .21, 19, 1)
    plate(brow, [[132, 173], [306, 222], [546, 298], [615, 337], [336, 251], [182, 205]], 175, trim, .09, .24, 21, 2)
    plate(brow, [[79, 50], [132, 67], [172, 113], [145, 125], [96, 104]], 173, dark, .14, .23, 20, 2)
    for (let j = 0; j < 5; j++) {
      const x = 98 + j * 10,
        y = 61 + j * 5
      plate(brow, [[x, y], [x + 6, y + 3], [x + 12, y + 32], [x + 5, y + 30]], 186, trim, .2, .08, 8, .6)
    }
    plate(lid, [[162, 414], [281, 458], [478, 475], [626, 429], [596, 488], [403, 521], [297, 496]], 54, ink, .01, -.08, 34, 1.5)
    plate(lid, [[213, 431], [353, 458], [462, 464], [582, 441], [632, 431], [581, 463], [479, 485], [319, 483]], 75, steel, .01, -.08, 34, 2)
    plate(lid, [[278, 448], [468, 467], [608, 435], [464, 463]], 89, trim, .06, -.08, 15, 1)
    plate(lid, [[142, 376], [227, 426], [346, 478], [465, 499], [583, 460], [628, 449], [558, 515], [438, 543], [300, 527], [222, 469]], 70, dark, .01, -.24, 33, 3)
    plate(lid, [[185, 398], [360, 476], [474, 493], [626, 449], [566, 484], [476, 509], [337, 490], [221, 435]], 93, trim, .024, .2, 15, 1)
    plate(lid, [[254, 471], [411, 519], [527, 512], [444, 537], [296, 505]], 96, outer, .12, .29, 12, 1)
    // Bridge between the inner eye bearing and the jaw.
    plate(p, [[599, 161], [667, 183], [724, 279], [834, 334], [834, 507], [806, 502]], 225, trim, .27, .02, 50, 2.7)
    plate(p, [[665, 183], [721, 260], [834, 328], [834, 497], [804, 493]], 232, trim, .26, .13, 46, 2)
    plate(p, [[800, 510], [834, 507], [834, 751], [810, 748], [731, 421], [702, 331]], 200, navy, .57, .13, 46)
    plate(p, [[793, 514], [831, 514], [831, 746], [812, 746]], 247, steel, .14, .24, 62, 2)
    plate(p, [[690, 353], [733, 425], [780, 626], [716, 483]], 112, dark, .19, .1, 36)
    plate(p, [[580, 674], [689, 540], [787, 758], [834, 791], [834, 852], [753, 802]], 85, dark, .21, .06)
    plate(p, [[667, 185], [713, 234], [809, 304], [829, 315], [829, 332], [750, 288], [706, 254]], 249, dark, .18, .14, 22, 1.4)
    plate(p, [[771, 455], [810, 518], [807, 633], [764, 488]], 242, trim, .3, .03, 27, 1.6)
    for (let j = 0; j < 6; j++) {
      const x = 767 + j * 4.6,
        y = 440 + j * 10
      plate(p, [[x, y], [x + 27, y - 15], [x + 29, y - 12], [x + 3, y + 4]], 269, ink, .14, .04, 15, .6)
    }
    plate(p, [[812, 571], [826, 583], [827, 737], [818, 720]], 272, dark, .02, .1, 17, 1)
    plate(p, [[548, -115], [605, -126], [777, 105], [756, 121], [624, 7]], 239, trim, .08, .14, 20, 1.5)
    plate(p, [[804, -126], [833, -86], [833, 83], [812, 58], [790, -41]], 269, trim, .13, .18, 29, 2.2)
    // A bolted bridge protects the synchronising mechanism.
    plate(p, [[748, 390], [831, 437], [831, 486], [796, 473]], 273, trim, .19, .05, 22, 2)
    plate(p, [[784, 426], [829, 448], [829, 466], [796, 453]], 297, ink, .27, .13, 19, 1.2)
    for (let j = 0; j < 4; j++) {
      const x = 793 + j * 9,
        y = 434 + j * 4
      plate(p, [[x, y], [x + 5, y + 2], [x + 7, y + 12], [x + 2, y + 11]], 310, trim, .1, .15, 11, .5)
    }
    plate(p, [[707, 300], [783, 359], [819, 388], [795, 381], [730, 336]], 276, dark, .2, .12, 26, 1.5)
    plate(p, [[750, 341], [816, 383], [798, 375]], 292, gold, .27, .09, 9, .65)
    plate(p, [[745, 498], [774, 552], [807, 726], [800, 715], [769, 595]], 199, trim, .13, .17, 22, 1.3)
    plate(p, [[720, 581], [751, 618], [779, 747], [754, 703]], 143, outer, .21, .21, 30, 2)
    // Jaw ribs, carbon ducts and turbine grilles.
    plate(p, [[57, 388], [165, 420], [302, 559], [573, 577], [668, 736], [636, 1286], [-210, 1286], [-215, 517]], -102, ink, .11, .02)
    for (let j = 0; j < 13; j++) {
      const a = at(380 + j * 6, 814 + j * 33, 5)
      box(p, a.x, a.y, a.z, 202, 13, 26, dark, -.43)
      box(p, a.x, a.y + 6, a.z + 12, 202, 2, 4, steel, -.43)
    }
    for (let j = 0; j < 19; j++) {
      const v = at(757, 794 + j * 23, 4)
      box(p, v.x, v.y, 4, 162, 10, 35, dark, 0)
      box(p, v.x, v.y + 4, 22, 162, 1.9, 4, steel)
    }
    plate(p, [[72, 445], [180, 370], [288, 491], [606, 569], [529, 677], [193, 644]], 32, dark, .25, .03)
    plate(p, [[97, 451], [255, 518], [530, 571], [608, 677], [486, 772], [254, 677]], 92, navy, .16, .11, 60, 3)
    plate(p, [[75, 457], [243, 685], [219, 810], [157, 821], [-13, 680], [-73, 535]], 84, outer, .08, .05, 90, 3)
    plate(p, [[74, 462], [242, 678], [165, 628], [-14, 524]], 114, outer, .07, -.12, 35)
    plate(p, [[175, 645], [242, 690], [220, 804], [157, 822]], 106, trim, .2, .04, 46)
    pin(p, 186, 636, 127, 10.5)
    pin(p, 160, 510, 93, 6.5)
    plate(p, [[536, 705], [619, 637], [563, 692], [546, 707]], 163, trim, .13, -.09, 18, 1.7)
    plate(p, [[26, 331], [70, 358], [101, 444], [35, 400]], 101, outer, .21, .13, 47, 3)
    plate(p, [[53, 335], [132, 394], [177, 453], [119, 421]], 127, trim, .17, .08, 24, 2)
    for (let j = 0; j < 5; j++) {
      const x = 65 + j * 8,
        y = 373 + j * 6
      plate(p, [[x, y], [x + 4, y + 4], [x + 13, y + 26], [x + 9, y + 23]], 137, dark, .09, .16, 30, .6)
    }
    pin(p, 59, 373, 129, 5)
    pin(p, 473, 729, 134, 5.2)
    pin(p, 531, 595, 136, 4.6)
    for (let j = 0; j < 4; j++) {
      const x = 21 + j * 23,
        y = 554 + j * 21
      plate(p, [[x, y], [x + 14, y + 12], [x - 12, y + 58], [x - 28, y + 42]], 108, ink, .04, .11, 22, 1, steel)
    }
    for (let j = 0; j < 3; j++) {
      const x = 527 + j * 21,
        y = 816 - j * 16
      plate(p, [[x, y], [x + 11, y - 9], [x + 5, y + 15], [x - 6, y + 23]], 144, dark, .15, .05, 30, .8)
    }
    plate(p, [[222, 820], [265, 698], [454, 779], [500, 1002], [471, 1020], [428, 821], [282, 758], [250, 830]], 58, steel, .13, .13, 49, 3)
    pin(p, 423, 792, 81, 7)
    plate(p, [[47, 397], [111, 441], [150, 496], [77, 461], [36, 439]], 103, trim, .15, .04, 19, 1.6)
    plate(p, [[25, 416], [51, 413], [130, 494], [110, 509]], 113, outer, .18, .09, 21, 1.3)
    plate(p, [[251, 656], [482, 754], [608, 656], [609, 676], [487, 774], [268, 683]], 148, trim, .1, -.04, 26, 1.7)
    plate(p, [[122, 574], [188, 626], [196, 753], [153, 723]], 112, outer, .19, .05, 24, 2.4)
    plate(p, [[96, 570], [142, 606], [159, 743], [101, 689]], 97, steel, .13, .09, 22, 1.5)
    for (let j = 0; j < 4; j++) {
      const a = at(90 + j * 14, 287 + j * 10, 21),
        b = at(161 + j * 14, 399 + j * 10, 21)
      rod(p, a, b, 4, j % 2 ? bronze : bright)
    }
    for (let j = 0; j < 6; j++) {
      const x = 267 + j * 26,
        y = 705 + j * 11
      plate(p, [[x, y], [x + 19, y + 8], [x + 16, y + 13], [x - 2, y + 4]], 91, ink, .15, .09, 10, .7)
    }
    plate(p, [[406, 1200], [484, 780], [625, 686], [702, 685], [753, 797], [684, 799], [505, 976], [498, 1200]], 118, outer, .21, .05, 78, 3)
    plate(p, [[620, 682], [694, 687], [750, 792], [690, 792]], 157, trim, .18, .02)
    plate(p, [[703, 691], [741, 594], [810, 791], [834, 793], [834, 851], [785, 851]], 143, trim, .17, .1, 52)
    plate(p, [[458, 1195], [520, 984], [684, 813], [663, 1290]], 69, dark, .18, .03, 60, 4)
    plate(p, [[-204, 592], [85, 831], [212, 1260], [-190, 1290]], 104, navy, .14, .17, 90, 3)
  }
  helmet(1);
  helmet(-1)
  plates.bake()
  bake()
  return {
    head,
    movement,
    optics,
    brows,
    lids
  }
}
