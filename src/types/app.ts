export interface StyleColors {
  wall: string;
  floor: string;
  wood: string;
  sofa: string;
  accent: string;
  metal: string;
  counter: string;
  tile: string;
}

export interface StyleMaterials {
  floor: 'go_thang' | 'go_xuong_ca' | 'gach_lon' | 'da' | 'be_tong' | 'gach_bong' | 'dat_nung';
  wall: 'son_phang' | 'son_hieu_ung' | 'op_go' | 'giay_dan' | 'gach_tran';
  fabric: 'vai_tron' | 'vai_tho' | 'nhung' | 'da';
  counter: 'da_tron' | 'da_van' | 'go' | 'be_tong';
}

export interface StyleFurniture {
  sofa:
    | 'vuong'
    | 'bo_tron'
    | 'chan_go'
    | 'module_thap'
    | 'khung_go_thap'
    | 'khung_go_may'
    | 'module_huu_co'
    | 'xay_be'
    | 'khung_may'
    | 'chan_xien'
    | 'da_khung_thep';
  coffeeTable: 'tron' | 'vuong' | 'doi_long_nhau';
  tvUnit: 'thap_chan_go' | 'treo_tuong' | 'kin_cham_san';
  diningTable: 'chu_nhat' | 'tron' | 'oval';
  chair: 'go' | 'nhua_cong' | 'may' | 'boc_nem';
  bed: 'bet_thap' | 'dau_boc_nem' | 'khung_go' | 'dau_may';
  wardrobe: 'canh_phang' | 'canh_kinh' | 'canh_may' | 'nan_go';
  kitchenCabinet: 'phang' | 'vien_khung' | 'nan_go';
  lamp:
    | 'cau'
    | 'chup_non'
    | 'thanh_ngang'
    | 'may_dan'
    | 'chup_vai'
    | 'den_giay'
    | 'den_tia'
    | 'den_ray';
}

export type StyleFeature =
  | 'goi_vang'
  | 'den_chup_vai'
  | 'nan_go_manh'
  | 'den_giay'
  | 'ke_treo'
  | 'mang_do'
  | 'may_dan'
  | 'quat_tran'
  | 'khung_cua_chop'
  | 'binh_gom'
  | 'canh_kho'
  | 'vom_cong'
  | 'gach_men_xanh'
  | 'nhieu_cay_la_lon'
  | 'den_toa_tia'
  | 'tu_chan_xien'
  | 'ong_lo'
  | 'den_ray_den'
  | 'guong_cong'
  | 'den_cau'
  | 'led_hat'
  | 'vien_dong'
  | 'lam_song_tram'
  | 'chau_go_tram';

export type DecorProp =
  | 'binh_gom'
  | 'sach'
  | 'nen_thom'
  | 'co_lau'
  | 'khay_da'
  | 'bat_trang_tri'
  | 'lo_thuy_tinh'
  | 'qua_cau'
  | 'dong_ho'
  | 'khung_nho';

export interface StyleDecor {
  rug: 'tron_mau' | 'vien' | 'hoa_van' | 'khong';
  curtain: 'voan' | 'vai_day' | 'rem_cuon' | 'khong';
  plants: 'it' | 'vua' | 'nhieu';
  art: 'truu_tuong' | 'phong_canh' | 'anh_khung' | 'khong';
  props?: DecorProp[];
  propColors?: string[];
}

export type Density = 'it' | 'vua' | 'nhieu';
export type Tone = 'light' | 'mid' | 'dark';

export interface InteriorStyle {
  id: string;
  name: string;
  desc: string;
  colors: StyleColors;
  materials: StyleMaterials;
  furniture: StyleFurniture;
  decor: StyleDecor;
  features?: StyleFeature[];
  layout: {
    density: Density;
    notes: string[];
  };
  suy_doan: string[];
  can_bo_sung: string[];
}

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export type OpeningType = 'door' | 'slidedoor' | 'window' | 'rail' | 'fold';
export type OpeningKind = 'rolling' | 'swing' | 'slide' | 'fold';
export type OpeningHinge = 'x0' | 'x1' | 'z0' | 'z1';
export type OpeningDir = 'x+' | 'x-' | 'z+' | 'z-';

export interface Opening extends Rect {
  id?: string;
  type: OpeningType;
  kind?: OpeningKind;
  h?: number;
  sill?: number;
  head?: number;
  closed?: boolean;
  swing?: number;
  hinge?: OpeningHinge;
  opensTo?: OpeningDir;
  face?: OpeningDir;
  openAngle?: number;
  leaves?: number;
  main?: boolean;
  desc?: string;
}

export type RoomUse = 'living' | 'bed' | 'work' | 'entry' | 'kitchen' | 'wc' | 'balcony' | 'hall';
export type RoomFloor = 'wood' | 'tile' | 'out';

export interface Room extends Rect {
  name: string;
  use?: RoomUse;
  floor: RoomFloor;
  view?: [number, number, number, number];
  autoFurnish?: boolean;
}

export type StairDir = 'straight' | 'l' | 'u';

export type VoidKind = 'skylight' | 'stair' | 'atrium';

export interface VoidOpening extends Rect {
  kind: VoidKind;
}

export type RoofType = 'concrete' | 'louver' | 'glass' | 'metal';

export interface RoofSlab extends Rect {
  type: RoofType;
  elevation: number;
}

export type ExtraPropType = 'car' | 'drying_rack' | 'chair';

export interface ExtraProp {
  type: ExtraPropType;
  model?: string;
  color?: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h?: number;
  rot: number;
}

export type EquipmentType = 'indoor_ac' | 'shaft' | 'other';

export interface EquipmentItem extends Rect {
  type: EquipmentType;
  name: string;
  elevation: number;
  h?: number;
}

export interface StairSpec {
  id: string;
  from: string;
  to: string;
  rise: number;
  risersOnDrawing?: number | null;
  width: number;
  path: [number, number][];
  winders?: number;
  tread?: number;
  flights?: number[];
}

export type PlanSchemaVersion = 'canho3d/2' | 'canho3d/1';

export type FurnitureType =
  | 'sofa'
  | 'coffee'
  | 'tvunit'
  | 'console'
  | 'desk'
  | 'dining'
  | 'bed'
  | 'nightstand'
  | 'wardrobe'
  | 'shoecab'
  | 'bar'
  | 'shelf'
  | 'fridge'
  | 'counter'
  | 'sink'
  | 'stove'
  | 'basin'
  | 'toilet'
  | 'shower'
  | 'washer'
  | 'acunit'
  | 'stair'
  | 'rug'
  | 'plant'
  | 'pendant'
  | 'art'
  | 'curtain';

export interface FurnitureItem {
  type: FurnitureType;
  x: number;
  z: number;
  w: number;
  d: number;
  rot: number;
  dir?: StairDir;
  fixed?: boolean;
}

export interface LevelPlan {
  id?: string;
  name?: string;
  elevation?: number;
  floorHeight?: number;
  ceil: number;
  walls: Rect[];
  openings: Opening[];
  rooms: Room[];
  items: FurnitureItem[];
  base?: FurnitureItem[];
  columns?: Rect[];
  voids?: VoidOpening[];
  roofs?: RoofSlab[];
  extras?: ExtraProp[];
  equipment?: EquipmentItem[];
}

export interface RoutePoint {
  lvIdx: number;
  x: number;
  z: number;
  stairId?: string;
  /** True when the waypoint lies outside the building footprint (skips indoor wall A* detours). */
  exterior?: boolean;
  /** Optional explicit camera elevation (world meters) for exterior/aerial viewpoints. */
  eyeY?: number;
  /** Optional explicit camera look-at target (world meters) for exterior orbital/spiral views. */
  lookAt?: [number, number, number];
  /** Optional speed multiplier relative to normal indoor walk speed. */
  speedScale?: number;
  /** Optional camera FOV (degrees) at this point for smooth exterior-to-interior lens transition. */
  fov?: number;
}

export interface SavedRoute {
  id: string;
  name: string;
  points: RoutePoint[];
  createdAt?: number;
}

export type NoteSeverity = 'error' | 'warning' | 'info';

export interface PlanNote {
  id?: string;
  level?: string | number;
  severity?: NoteSeverity | 'warn';
  message: string;
  x?: number;
  z?: number;
  rect?: Rect;
  ack?: boolean;
}

export interface Plan extends LevelPlan {
  schema?: PlanSchemaVersion;
  unit?: 'm';
  activeLevel?: number;
  levels?: LevelPlan[];
  stairs?: StairSpec[];
  routes?: SavedRoute[];
  notes?: PlanNote[];
  acknowledgedNotes?: string[];
  isImported?: boolean;
  assumptions?: string[];
  conflicts?: string[];
}

export type AppMode = 'walk' | 'orbit' | 'edit' | 'route';
export type OrbitView = 'level' | 'all';
export type OrbitPreset = 'iso' | 'top' | 'front' | 'side';
export type EditTool =
  | 'select'
  | 'wall'
  | 'door'
  | 'slidedoor'
  | 'window'
  | 'rail'
  | 'room'
  | 'column'
  | 'stair'
  | 'furn'
  | 'scale';

export type PhotoQuality = 'fast' | 'good' | 'best';
export type PhotoFormat = 'jpeg' | 'png';
export type GraphicsQuality = 'lite' | 'high';

export interface PhotoCaptureResult {
  url: string;
  format: PhotoFormat;
  width: number;
  height: number;
}

export interface BeautyShot {
  id: string;
  label: string;
  roomName: string;
  lvIdx: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  eyeY: number;
  fov: number;
  pitch: number;
  hideBackWall?: boolean;
  roomRect: Rect;
}

export interface SelectedEntity {
  kind: 'items' | 'openings' | 'walls' | 'rooms';
  index: number;
}

export interface ColorOverride {
  wall?: string;
  wood?: string;
  sofa?: string;
  accent?: string;
}

export interface UiPrefs {
  tone: Tone;
  accentIdx: number;
  density: Density;
  search: string;
  graphics?: GraphicsQuality;
  autoDecor?: boolean;
  spaceSaving?: boolean;
  carColor?: string;
}

export interface EffectivePalette extends StyleColors {
  acc: string;
  st: InteriorStyle;
}

export interface LayoutOption {
  items: FurnitureItem[];
  miss: string[];
  blocked: string[];
  seed: number;
}

export interface BgImage {
  img: HTMLImageElement;
  m: number; // meters per pixel
}

export interface StyleStatus {
  message: string;
  isError: boolean;
}
