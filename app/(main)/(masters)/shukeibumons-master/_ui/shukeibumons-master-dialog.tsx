import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { TextFieldElement } from 'react-hook-form-mui';

import { User } from '@/app/(main)/_lib/types';
import { FormBox } from '@/app/(main)/_ui/form-box';

import { useMasterDialog } from '../../_lib/use-master-dialog';
import { MasterDialogFrame } from '../../_ui/master-dialog-frame';
import { emptyShukeibumon, formItems } from '../_lib/datas';
import { addNewShukeibumon, getChosenShukeibumon, updateShukeibumon } from '../_lib/funcs';
import { ShukeibumonsMasterDialogSchema } from '../_lib/types';

/**
 * 集計部門マスタ詳細ダイアログ
 * @param
 * @returns {JSX.Element} 集計部門マスタ詳細ダイアログ
 */
export const ShukeibumonsMasterDialog = ({
  user,
  shukeibumonId,
  handleClose,
  refetchShukeibumons,
}: {
  user: User;
  shukeibumonId: number;
  handleClose: () => void;
  refetchShukeibumons: () => void;
}) => {
  /* useForm ----------------------------------------- */
  const form = useForm({
    mode: 'onChange',
    reValidateMode: 'onChange',
    resolver: zodResolver(ShukeibumonsMasterDialogSchema),
    defaultValues: {},
  });
  const { control } = form;

  /* 新規・編集・無効化の共通処理 */
  const md = useMasterDialog({
    id: shukeibumonId,
    empty: emptyShukeibumon,
    form,
    load: () => getChosenShukeibumon(shukeibumonId),
    add: (data) => addNewShukeibumon(data, user?.name ?? ''),
    update: (data) => updateShukeibumon(data, shukeibumonId, user?.name ?? ''),
    setDelFlg: (values, delFlg) => updateShukeibumon({ ...values, delFlg }, shukeibumonId, user?.name ?? ''),
    onSaved: refetchShukeibumons,
    onClose: handleClose,
  });
  const { editable } = md;

  return (
    <MasterDialogFrame md={md} user={user} title="集計部門マスタ登録" deleteName={form.watch('shukeibumonNam')}>
      <FormBox formItem={formItems[0]} required>
        <TextFieldElement
          name="shukeibumonNam"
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
