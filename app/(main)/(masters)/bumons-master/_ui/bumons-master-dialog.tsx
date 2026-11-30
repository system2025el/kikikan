import { zodResolver } from '@hookform/resolvers/zod';
import { MenuItem, Select } from '@mui/material';
import { grey } from '@mui/material/colors';
import { useState } from 'react';
import { Controller, TextFieldElement, useForm } from 'react-hook-form-mui';

import { User } from '@/app/(main)/_lib/types';

import { FormBox, selectNone, SelectTypes } from '../../../_ui/form-box';
import { FAKE_NEW_ID } from '../../_lib/constants';
import { useMasterDialog } from '../../_lib/use-master-dialog';
import { MasterDialogFrame } from '../../_ui/master-dialog-frame';
import { emptyBumon, formItems } from '../_lib/datas';
import { addNewBumon, getBumonMasterDialogData, updateBumon } from '../_lib/funcs';
import { BumonsMasterDialogSchema } from '../_lib/types';

/**
 * 部門マスタ詳細ダイアログ
 * @param
 * @returns {JSX.Element} 部門マスタ詳細ダイアログコンポーネント
 */
export const BumonsMasterDialog = ({
  user,
  bumonId,
  handleClose,
  refetchBumons,
}: {
  user: User;
  bumonId: number;
  handleClose: () => void;
  refetchBumons: () => void;
}) => {
  /* useState -------------------------------------- */
  /* フォーム内のセレクトoptions */
  const [selectOptions, setSelectOptions] = useState<{
    d: SelectTypes[];
    s: SelectTypes[];
  }>({ d: [], s: [] });

  /* useForm ----------------------------------------- */
  const form = useForm({
    mode: 'onChange',
    reValidateMode: 'onChange',
    resolver: zodResolver(BumonsMasterDialogSchema),
    defaultValues: emptyBumon,
  });
  const { control } = form;

  /* 新規・編集・無効化の共通処理 */
  const md = useMasterDialog({
    id: bumonId,
    empty: emptyBumon,
    form,
    // 選択肢と部門を1回の Server Action で取る（新規のときは部門は null）
    load: async () => {
      const { selections, bumon } = await getBumonMasterDialogData(bumonId);
      setSelectOptions(selections!);
      return bumon;
    },
    loadOnNew: true,
    add: (data) => addNewBumon(data, user?.name ?? ''),
    update: (data) => updateBumon(data, bumonId, user?.name ?? ''),
    setDelFlg: (values, delFlg) => updateBumon({ ...values, delFlg }, bumonId, user?.name ?? ''),
    onSaved: refetchBumons,
    onClose: handleClose,
  });
  const { editable } = md;

  return (
    <MasterDialogFrame md={md} user={user} title="部門マスタ登録" deleteName={form.watch('bumonNam')}>
      <FormBox formItem={formItems[0]} required>
        <TextFieldElement
          name="bumonNam"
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
        <Controller
          name="daibumonId"
          control={control}
          defaultValue={0}
          disabled={editable ? false : true}
          render={({ field }) => (
            <Select {...field} sx={{ width: 250 }}>
              {[selectNone, ...selectOptions!.d].map((opt) => (
                <MenuItem key={opt.id} value={opt.id} sx={opt.id === FAKE_NEW_ID ? { color: grey[600] } : undefined}>
                  {opt.label}
                </MenuItem>
              ))}
            </Select>
          )}
        />
      </FormBox>
      <FormBox formItem={formItems[4]}>
        <Controller
          name="shukeibumonId"
          control={control}
          defaultValue={0}
          disabled={editable ? false : true}
          render={({ field }) => (
            <Select {...field} sx={{ width: 250 }}>
              {[selectNone, ...selectOptions!.s].map((opt) => (
                <MenuItem key={opt.id} value={opt.id} sx={opt.id === FAKE_NEW_ID ? { color: grey[600] } : undefined}>
                  {opt.label}
                </MenuItem>
              ))}
            </Select>
          )}
        />
      </FormBox>
    </MasterDialogFrame>
  );
};
