import { Typography } from '@mui/material';
import { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getCurrentUser } from '@/app/(main)/_lib/auth';

import { permission } from '../../_lib/permission';
import { IsshikisMaster } from './_ui/isshiki-master';

export const metadata: Metadata = {
  title: '一式マスタ',
  description: '一式マスタページです',
};

const Page = async () => {
  const user = await getCurrentUser();
  if (!user) {
    await redirect('/login');
    return;
  }

  const hasPermission = !!(user.permission.masters & permission.mst_ref);

  if (!hasPermission) {
    return <Typography>このページを閲覧する権限がありません。</Typography>;
  }
  return <IsshikisMaster user={user} />;
};

export default Page;
