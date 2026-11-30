'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { TextField, Typography } from '@mui/material';
import { CheckboxElement, Controller, TextFieldElement, useForm } from 'react-hook-form-mui';

import { User } from '@/app/(main)/_lib/types';
import { FormBox } from '@/app/(main)/_ui/form-box';

import { useMasterDialog } from '../../_lib/use-master-dialog';
import { MasterDialogFrame } from '../../_ui/master-dialog-frame';
import { emptyCustomer, formItems } from '../_lib/datas';
import { addNewCustomer, getChosenCustomer, updateCustomer } from '../_lib/funcs';
import { CustomersMaterDialogSchema } from '../_lib/types';

/**
 * 顧客マスタの顧客詳細ダイアログ
 * @param props
 * @returns {JSX.Element} 顧客ダイアログ
 */
export const CustomersMasterDialog = ({
  user,
  customerId,
  handleClose,
  refetchCustomers,
}: {
  user: User;
  customerId: number;
  handleClose: () => void;
  refetchCustomers: () => void;
}) => {
  /* useForm ----------------------------------------- */
  const form = useForm({
    mode: 'onChange',
    reValidateMode: 'onChange',
    defaultValues: emptyCustomer,
    resolver: zodResolver(CustomersMaterDialogSchema),
  });
  const { control } = form;

  /* 新規・編集・無効化の共通処理 */
  const md = useMasterDialog({
    id: customerId,
    empty: emptyCustomer,
    form,
    load: () => getChosenCustomer(customerId),
    add: (data) => addNewCustomer(data, user?.name ?? ''),
    update: (data) => updateCustomer(data, customerId, user?.name ?? ''),
    setDelFlg: (values, delFlg) => updateCustomer({ ...values, delFlg }, customerId, user?.name ?? ''),
    onSaved: refetchCustomers,
    onClose: handleClose,
  });
  const { editable } = md;

  return (
    <MasterDialogFrame md={md} user={user} title="顧客マスタ登録" deleteName={form.watch('kokyakuNam')}>
      <FormBox formItem={formItems[0]}>
        <TextField value={customerId === -100 ? '' : customerId} sx={{ width: 120 }} disabled />
      </FormBox>
      <FormBox formItem={formItems[1]} required>
        <TextFieldElement
          name="kokyakuNam"
          control={control}
          label={editable ? formItems[1].exsample : ''}
          fullWidth
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[2]} required>
        <TextFieldElement
          name="kana"
          control={control}
          label={editable ? formItems[2].exsample : ''}
          fullWidth
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[3]}>
        <Controller
          name="nebikiRat"
          control={control}
          disabled={editable ? false : true}
          render={({ field }) => (
            <TextField
              {...field}
              onChange={(e) => {
                const raw = e.target.value;
                if (/^\d*$/.test(raw)) {
                  field.onChange(raw === '' ? '' : Number(raw));
                }
              }}
              type="number"
              sx={{
                width: 120,
                '& .MuiInputBase-input': {
                  textAlign: 'right',
                },
                '& input[type=number]::-webkit-inner-spin-button': {
                  WebkitAppearance: 'none',
                  margin: 0,
                },
              }}
            />
          )}
        />
        <Typography>%</Typography>
      </FormBox>
      <FormBox formItem={formItems[5]}>
        <TextFieldElement
          name="keisho"
          control={control}
          label={editable ? formItems[5].exsample : ''}
          fullWidth
          sx={{ width: 120 }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[6]}>
        <TextFieldElement
          name="adrPost"
          control={control}
          label={editable ? formItems[6].exsample : ''}
          fullWidth
          sx={{ width: 200 }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[7]}>
        <TextFieldElement
          name="adrShozai"
          control={control}
          label={editable ? formItems[7].exsample : ''}
          fullWidth
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[8]}>
        <TextFieldElement
          name="adrTatemono"
          control={control}
          label={editable ? formItems[8].exsample : ''}
          fullWidth
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[9]}>
        <TextFieldElement
          name="adrSonota"
          control={control}
          label={editable ? formItems[9].exsample : ''}
          fullWidth
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[10]}>
        <TextFieldElement
          name="tel"
          control={control}
          label={editable ? formItems[10].exsample : ''}
          fullWidth
          sx={{ width: 200 }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[11]}>
        <TextFieldElement
          name="telMobile"
          control={control}
          label={editable ? formItems[11].exsample : ''}
          fullWidth
          sx={{ width: 200 }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[12]}>
        <TextFieldElement
          name="fax"
          control={control}
          label={editable ? formItems[12].exsample : ''}
          fullWidth
          sx={{ width: 200 }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[13]}>
        <TextFieldElement
          name="mail"
          control={control}
          label={editable ? formItems[13].exsample : ''}
          fullWidth
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
          type="email"
        />
      </FormBox>
      <FormBox formItem={formItems[14]}>
        <TextFieldElement
          multiline
          name="mem"
          control={control}
          label={editable ? formItems[14].exsample : ''}
          fullWidth
          minRows={3}
          maxRows={3}
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[15]}>
        <CheckboxElement name="dspFlg" control={control} size="medium" disabled={editable ? false : true} />
      </FormBox>
    </MasterDialogFrame>
  );
};
