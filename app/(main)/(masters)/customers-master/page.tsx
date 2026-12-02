import { Typography } from '@mui/material';
import { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { getCurrentUser } from '@/app/(main)/_lib/auth';

import { permission } from '../../_lib/permission';
import { CustomersMaster } from './_ui/customers-master';

export const metadata: Metadata = {
  title: '顧客マスタ',
  description: '顧客マスタページです',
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
  return <CustomersMaster user={user} />;
};

export default Page;
