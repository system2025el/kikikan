import 'server-only';

import { SCHEMA } from '../schema';
import { createClient } from '../supabase-server';
import { TWeeklyValues } from '../types/t-weekly-type';

export const upsertTWeekly = async (data: TWeeklyValues) => {
  const supabase = await createClient();
  try {
    // レコードの存在確認
    const { data: rows, error } = await supabase
      .schema(SCHEMA)
      .from('t_weekly')
      .select('*')
      .eq('weekly_dat', data.weekly_dat);

    if (error) {
      return { error };
    }

    if (rows && rows?.length > 0) {
      const { weekly_dat, add_dat, add_user, ...rest } = data;
      // 更新
      return await supabase.schema(SCHEMA).from('t_weekly').update(rest).eq('weekly_dat', data.weekly_dat);
    } else {
      const { upd_dat, upd_user, ...rest } = data;

      if (
        !(
          (!rest.mem || rest.mem.trim() === '') &&
          (!rest.tanto_nam || rest.tanto_nam.trim() === '') &&
          rest.holiday_flg === 0
        )
      ) {
        // 新規挿入
        return await supabase.schema(SCHEMA).from('t_weekly').insert(rest);
      }
      // 空の内容なので行を作らない
      return { error: null };
    }
  } catch (e) {
    throw new Error('[upsertTWeekly] DBエラー:', { cause: e });
  }
};
