import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { TextFieldElement } from 'react-hook-form-mui';

import { User } from '@/app/(main)/_lib/types';
import { FormBox } from '@/app/(main)/_ui/form-box';

import { useMasterDialog } from '../../_lib/use-master-dialog';
import { MasterDialogFrame } from '../../_ui/master-dialog-frame';
import { emptyDaibumon, formItems } from '../_lib/datas';
import { addNewDaibumon, getChosenDaibumon, updateDaibumon } from '../_lib/funcs';
import { DaibumonsMasterDialogSchema } from '../_lib/types';

/**
 * 大部門マスタ詳細ダイアログ
 * @param
 * @returns {JSX.Element} 大部門マスタ詳細ダイアログコンポーネント
 */
export const DaibumonsMasterDialog = ({
  user,
  daibumonId,
  handleClose,
  refetchDaibumons,
}: {
  user: User;
  daibumonId: number;
  handleClose: () => void;
  refetchDaibumons: () => void;
}) => {
  /* useForm ----------------------------------------- */
  const form = useForm({
    mode: 'onChange',
    reValidateMode: 'onChange',
    resolver: zodResolver(DaibumonsMasterDialogSchema),
    defaultValues: emptyDaibumon,
  });
  const { control } = form;

  /* 新規・編集・無効化の共通処理 */
  const md = useMasterDialog({
    id: daibumonId,
    empty: emptyDaibumon,
    form,
    load: () => getChosenDaibumon(daibumonId),
    add: (data) => addNewDaibumon(data, user?.name ?? ''),
    update: (data) => updateDaibumon(data, daibumonId, user?.name ?? ''),
    setDelFlg: (values, delFlg) => updateDaibumon({ ...values, delFlg }, daibumonId, user?.name ?? ''),
    onSaved: refetchDaibumons,
    onClose: handleClose,
  });
  const { editable } = md;

  return (
    <MasterDialogFrame md={md} user={user} title="大部門マスタ登録" deleteName={form.watch('daibumonNam')}>
      <FormBox formItem={formItems[0]} required>
        <TextFieldElement
          name="daibumonNam"
          control={control}
          label={editable ? formItems[0].exsample : ''}
          fullWidth
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[2]}>
        <TextFieldElement
          multiline
          name="mem"
          control={control}
          label={editable ? formItems[2].exsample : ''}
          fullWidth
          minRows={3}
          maxRows={3}
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
    </MasterDialogFrame>
  );
};
