//import '/globals.css';

import 'rsuite/dist/rsuite-no-reset.min.css';

import { redirect } from 'next/navigation';
import React, { Suspense } from 'react';
import { CustomProvider } from 'rsuite';
import { jaJP } from 'rsuite/esm/locales';

import { getCurrentUser } from '@/app/(main)/_lib/auth';

import { DirtyProvider } from './_ui/dirty-context';
import Sidebar from './_ui/sidebar';
import { TabFocusResponder } from './_ui/tab-focus-responder';

// /** @type {Metadata} metadata */
// export const metadata: Metadata = {
//   //title: '機材管理',
//   title: {
//     template: '機材管理 - %s',
//     default: '機材管理',
//   },
//   description: '',
// };

/**
 * Layout
 * @param {React.ReactNode} children
 * @returns
 */
const Layout = async ({ children }: Readonly<{ children: React.ReactNode }>) => {
  // // 1. サーバーサイドでセッション確認
  // const supabase = await createClient();
  // const {
  //   data: { user },
  // } = await supabase.auth.getUser();

  // // Middlewareでもガードしていますが、念のためここでもチェック
  // if (!user) {
  //   redirect('/login');
  // }

  // // 2. DBから最新のユーザ情報を取得
  // const data = await getChosenUser(user.email!);

  // if (!data) {
  //   redirect('/login');
  // }

  // const userData: User = {
  //   id: FAKE_NEW_ID,
  //   name: data.tantouNam,
  //   email: data.mailAdr,
  //   permission: data.permission,
  // };

  // DB接続エラーなどの例外は捕まえず、エラー画面（app/error.tsx）に任せる。
  // /login へ逃がすと、middleware の「ログイン済みで /login → /dashboard」との間でリダイレクトが止まらなくなる
  const userData = await getCurrentUser();

  if (!userData) {
    redirect('/login');
  }
  /* jsx
  ---------------------------------------------------------------------------------------------------- */
  return (
    <CustomProvider locale={jaJP}>
      <DirtyProvider>
        <Suspense fallback={null}>
          <TabFocusResponder />
        </Suspense>
        <Sidebar user={userData}>{children}</Sidebar>
      </DirtyProvider>
    </CustomProvider>
  );
};
export default Layout;
