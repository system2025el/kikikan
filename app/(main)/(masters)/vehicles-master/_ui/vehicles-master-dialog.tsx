import { zodResolver } from '@hookform/resolvers/zod';
import { CheckboxElement, TextFieldElement, useForm } from 'react-hook-form-mui';

import { User } from '@/app/(main)/_lib/types';

import { FormBox } from '../../../_ui/form-box';
import { useMasterDialog } from '../../_lib/use-master-dialog';
import { MasterDialogFrame } from '../../_ui/master-dialog-frame';
import { emptyVeh, formItems } from '../_lib/datas';
import { addNewVeh, getChosenVeh, updateVeh } from '../_lib/funcs';
import { VehsMasterDialogSchema } from '../_lib/types';
/**
 * 車両マスタの詳細ダイアログ
 * @param
 * @returns {JSX.Element} 車両マスタの詳細ダイアログのコンポーネント
 */
export const VehiclesMasterDialog = ({
  user,
  vehicleId,
  handleClose,
  refetchVehs,
}: {
  user: User;
  vehicleId: number;
  handleClose: () => void;
  refetchVehs: () => Promise<void>;
}) => {
  /* useForm ----------------------------------------- */
  const form = useForm({
    mode: 'onChange',
    reValidateMode: 'onChange',
    resolver: zodResolver(VehsMasterDialogSchema),
    defaultValues: {},
  });
  const { control } = form;

  /* 新規・編集・無効化の共通処理 */
  const md = useMasterDialog({
    id: vehicleId,
    empty: emptyVeh,
    form,
    load: () => getChosenVeh(vehicleId),
    add: (data) => addNewVeh(data, user?.name ?? ''),
    update: (data) => updateVeh(data, vehicleId, user?.name ?? ''),
    setDelFlg: (values, delFlg) => updateVeh({ ...values, delFlg }, vehicleId, user?.name ?? ''),
    onSaved: refetchVehs,
    onClose: handleClose,
  });
  const { editable } = md;

  return (
    <MasterDialogFrame md={md} user={user} title="車両マスタ登録" deleteName={form.watch('sharyoNam')}>
      <FormBox formItem={formItems[0]} required>
        <TextFieldElement
          name="sharyoNam"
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
      <FormBox formItem={formItems[3]}>
        <CheckboxElement name="dspFlg" control={control} size="medium" disabled={editable ? false : true} />
      </FormBox>
    </MasterDialogFrame>
  );
};
