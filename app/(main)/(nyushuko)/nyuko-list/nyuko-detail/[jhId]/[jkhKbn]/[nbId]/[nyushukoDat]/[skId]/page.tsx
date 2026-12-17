import { Typography } from '@mui/material';
import { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { SAGYO_KBN_ID } from '@/app/_lib/constants';
import { getCurrentUser } from '@/app/(main)/_lib/auth';
import { getNyushukoFixState } from '@/app/(main)/_lib/nyushuko-fix-state';
import { permission } from '@/app/(main)/_lib/permission';
import { NyushukoDetailNotFound } from '@/app/(main)/_ui/nyushuko-not-found';

import { getNyukoDetail, getNyukoDetailTable } from './_lib/funcs';
import { NyukoDetail } from './_ui/nyuko-detail';

export const generateMetadata = async (props: {
  params: Promise<{
    jhId: string;
    jkhKbn: string;
    nbId: string;
    nyushukoDat: string;
    skId: string;
  }>;
}): Promise<Metadata> => {
  const description = '入庫明細ページです';
  // getNyukoDetail は権限が無いと例外を投げ、Page の「権限がありません」より先にエラーページになるので先に確かめる
  const user = await getCurrentUser();
  if (!user || !(user.permission.nyushuko & permission.nyushuko_ref)) return { title: '入庫明細', description };

  const params = await props.params;
  const product = await getNyukoDetail(
    Number(params.jhId),
    Number(params.jkhKbn),
    Number(params.nbId),
    decodeURIComponent(params.nyushukoDat),
    Number(params.skId)
  );

  return {
    title: `入庫明細 ${product?.koenNam}`,
    description,
  };
};

const Page = async (props: {
  params: Promise<{
    jhId: string;
    jkhKbn: string;
    nbId: string;
    nyushukoDat: string;
    skId: string;
  }>;
}) => {
  const params = await props.params;

  const user = await getCurrentUser();
  if (!user) {
    await redirect('/login');
    return;
  }

  const hasPermission = !!(user.permission.nyushuko & permission.nyushuko_ref);

  if (!hasPermission) {
    return <Typography>このページを閲覧する権限がありません。</Typography>;
  }

  // 入庫詳細、入庫詳細テーブルデータ
  const [nyukoDetailData, nyukoDetailTableData] = await Promise.all([
    getNyukoDetail(
      Number(params.jhId),
      Number(params.jkhKbn),
      Number(params.nbId),
      decodeURIComponent(params.nyushukoDat),
      Number(params.skId)
    ),
    getNyukoDetailTable(
      Number(params.jhId),
      Number(params.jkhKbn),
      Number(params.nbId),
      decodeURIComponent(params.nyushukoDat),
      Number(params.skId)
    ),
  ]);

  if (!nyukoDetailData || !nyukoDetailTableData) {
    return <NyushukoDetailNotFound message="入庫明細が見つかりません。" />;
  }

  // 合体している全ヘッダーの到着状況（なし／一部／全部）
  const fixState = await getNyushukoFixState(
    Number(params.jhId),
    nyukoDetailData.juchuKizaiHeadIds,
    SAGYO_KBN_ID.nyukoConfirmed,
    nyukoDetailData.nyushukoDat,
    Number(params.nbId)
  );
  return (
    <NyukoDetail
      user={user}
      nyukoDetailData={nyukoDetailData}
      nyukoDetailTableData={nyukoDetailTableData}
      fixSts={fixState.fixSts}
    />
  );
};
export default Page;
