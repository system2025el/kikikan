import { Typography } from '@mui/material';
import { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getCurrentUser } from '@/app/(main)/_lib/auth';
import { permission } from '@/app/(main)/_lib/permission';

import { getChosenQuot, getQuotOptions } from '../../_lib/funcs';
import { withQuotTotals } from '../../_lib/quot-totals';
import { QuotHeadValues } from '../../_lib/types';
import { Quotation } from '../../_ui/quotation';

export const metadata: Metadata = {
  title: '見積',
  description: '見積(編集)ページです',
};

const Page = async ({ params }: { params: Promise<{ id: string }> }) => {
  const param = await params;
  const quotId = Number(param.id);

  const user = await getCurrentUser();
  if (!user) {
    await redirect('/login');
    return;
  }

  const hasPermission = !!(user.permission.juchu & permission.juchu_ref);

  if (!hasPermission) {
    return <Typography>このページを閲覧する権限がありません。</Typography>;
  }

  // 選択肢は見積と同時に取る
  const [data, options] = await Promise.all([getChosenQuot(quotId), getQuotOptions()]);
  const quot: QuotHeadValues = withQuotTotals(data.m);
  const order = data.j ?? {
    juchuHeadId: null,
    juchuSts: null,
    juchuDat: null,
    juchuRange: { strt: null, end: null },
    nyuryokuUser: null,
    koenNam: null,
    koenbashoNam: null,
    kokyaku: { id: null, name: null },
    kokyakuTantoNam: null,
    mem: null,
    nebikiAmt: null,
    zeiKbn: null,
  };
  return <Quotation user={user} order={order} isNew={false} quot={quot} options={options} />;
};

export default Page;
