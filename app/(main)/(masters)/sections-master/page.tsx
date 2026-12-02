import { Typography } from '@mui/material';
import { redirect } from 'next/navigation';

import { getCurrentUser } from '@/app/(main)/_lib/auth';

import { permission } from '../../_lib/permission';
import { SectionsMaster } from './_ui/sections-master';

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
  return <SectionsMaster user={user} />;
};
export default Page;
