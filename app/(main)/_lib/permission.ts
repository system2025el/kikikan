export const permission = {
  none: 0,
  juchu_ref: 1,
  juchu_upd: 2,
  juchu_full: 1 | 2,
  nyushuko_ref: 4,
  nyushuko_upd: 8,
  nyushuko_full: 4 | 8,
  mst_ref: 16,
  mst_upd: 32,
  mst_full: 16 | 32,
  ht: 64,
  login: 128,
  sche_upd: 256,
  system: 65535,
} as const;

/**
 * m_user.permission（数値）を区分ごとに分ける
 * @param num m_user.permission
 * @returns 区分ごとの権限（User.permission と同じ形）
 */
export const splitPermission = (num: number) => ({
  juchu: num & permission.juchu_full,
  nyushuko: num & permission.nyushuko_full,
  masters: num & permission.mst_full,
  ht: num & permission.ht,
  loginSetting: num & permission.login,
  schedule: num & permission.sche_upd,
});
