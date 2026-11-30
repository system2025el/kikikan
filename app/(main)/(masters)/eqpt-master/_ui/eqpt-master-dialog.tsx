import { zodResolver } from '@hookform/resolvers/zod';
import { Box, Button, MenuItem, Select, TextField } from '@mui/material';
import { grey } from '@mui/material/colors';
import { useState } from 'react';
import { CheckboxElement, Controller, SelectElement, TextFieldElement, useForm } from 'react-hook-form-mui';

import { openOrFocusTab } from '@/app/(main)/_lib/tab-focus';
import { User } from '@/app/(main)/_lib/types';

import { FormBox, selectNone, SelectTypes } from '../../../_ui/form-box';
import { FAKE_NEW_ID } from '../../_lib/constants';
import { useMasterDialog } from '../../_lib/use-master-dialog';
import { MasterDialogFrame } from '../../_ui/master-dialog-frame';
import { emptyEqpt, formItems } from '../_lib/datas';
import { addNewEqpt, getEqptMasterDialogData, updateEqpt } from '../_lib/funcs';
import { EqptsMasterDialogSchema, EqptsMasterDialogValues } from '../_lib/types';

export const EqMasterDialog = ({
  user,
  eqptId,
  handleClose,
  refetchEqpts,
}: {
  user: User;
  eqptId: number;
  handleClose: () => void;
  refetchEqpts: () => Promise<void>;
}) => {
  /* useState --------------------- */
  /* eqpt更新前の */
  const [currentEqpt, setCurrentEqpt] = useState<EqptsMasterDialogValues>(emptyEqpt);
  /* フォーム内のセレクトoptions */
  const [selectOptions, setSelectOptions] = useState<{
    d: SelectTypes[];
    s: SelectTypes[];
    b: SelectTypes[];
    shozoku: SelectTypes[];
    section: SelectTypes[];
  }>({ d: [], s: [], b: [], shozoku: [], section: [] });
  /* 保有数 */
  const [kizaiQty, setKizaiQty] = useState<{ yuko: number; ng: number }>({ yuko: 0, ng: 0 });

  /* useForm ----------------------------------------- */
  const form = useForm({
    mode: 'onChange',
    reValidateMode: 'onChange',
    defaultValues: emptyEqpt,
    resolver: zodResolver(EqptsMasterDialogSchema),
  });
  const { control } = form;

  /* 新規・編集・無効化の共通処理 */
  const md = useMasterDialog({
    id: eqptId,
    empty: emptyEqpt,
    form,
    // 選択肢と機材を1回の Server Action で取る（新規のときは機材は null）
    load: async () => {
      const { selections, eqpt } = await getEqptMasterDialogData(eqptId);
      setSelectOptions(selections);
      if (!eqpt) return null;
      setKizaiQty(eqpt.qty);
      setCurrentEqpt(eqpt.data);
      return eqpt.data;
    },
    loadOnNew: true,
    add: (data) => addNewEqpt(data, user?.name ?? ''),
    update: (data) => updateEqpt(currentEqpt, data, eqptId, user?.name ?? ''),
    setDelFlg: (values, delFlg) => updateEqpt(currentEqpt, { ...values, delFlg }, eqptId, user?.name ?? ''),
    onSaved: refetchEqpts,
    onClose: handleClose,
  });
  const { editable, isNew } = md;

  return (
    <MasterDialogFrame md={md} user={user} title="機材マスタ登録" deleteName={form.watch('kizaiNam')}>
      <FormBox formItem={formItems[0]} required>
        <TextFieldElement
          name="kizaiNam"
          control={control}
          label={editable ? formItems[0].exsample : ''}
          fullWidth
          sx={{ maxWidth: 500 }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[1]}>
        <TextField
          value={kizaiQty ? String(Number(kizaiQty.yuko ?? 0) + Number(kizaiQty.ng ?? 0)) : ''}
          disabled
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
        <Box ml={1}>
          <Button onClick={() => openOrFocusTab(`/rfid-master/${eqptId}`)} disabled={isNew}>
            RFIDマスタ
          </Button>
        </Box>
      </FormBox>
      <FormBox formItem={formItems[2]}>
        <TextField
          value={kizaiQty.ng ? String(kizaiQty.ng ?? 0) : 0}
          disabled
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
      </FormBox>
      <FormBox formItem={formItems[3]}>
        <TextField
          value={kizaiQty.yuko ? String(kizaiQty.yuko ?? 0) : 0}
          disabled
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
      </FormBox>
      <FormBox formItem={formItems[4]}>
        <Controller
          name="sectionNum"
          control={control}
          disabled={editable ? false : true}
          render={({ field }) => (
            <Select {...field} sx={{ width: 250 }}>
              {[selectNone, ...selectOptions.section].map((opt) => (
                <MenuItem key={opt.id} value={opt.id} sx={opt.id === FAKE_NEW_ID ? { color: grey[600] } : undefined}>
                  {opt.label}
                </MenuItem>
              ))}
            </Select>
          )}
        />
      </FormBox>
      <FormBox formItem={formItems[5]} required>
        <SelectElement
          name="shozokuId"
          control={control}
          disabled={editable ? false : true}
          sx={{ width: 250 }}
          options={selectOptions.shozoku!}
        />
      </FormBox>
      <FormBox formItem={formItems[6]}>
        <TextFieldElement
          name="bldCod"
          control={control}
          label={editable ? formItems[6].exsample : ''}
          fullWidth
          sx={{ maxWidth: '50%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[7]}>
        <TextFieldElement
          name="tanaCod"
          control={control}
          label={editable ? formItems[7].exsample : ''}
          fullWidth
          sx={{ maxWidth: '50%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[8]}>
        <TextFieldElement
          name="edaCod"
          control={control}
          label={editable ? formItems[8].exsample : ''}
          fullWidth
          sx={{ maxWidth: '50%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[9]}>
        <TextFieldElement
          name="kizaiGrpCod"
          control={control}
          label={editable ? formItems[9].exsample : ''}
          fullWidth
          sx={{ maxWidth: '50%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[10]}>
        <TextFieldElement
          name="dspOrdNum"
          control={control}
          label={editable ? formItems[10].exsample : ''}
          fullWidth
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
          type="number"
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[11]}>
        <TextFieldElement
          multiline
          name="mem"
          control={control}
          label={editable ? formItems[11].exsample : ''}
          fullWidth
          minRows={3}
          maxRows={3}
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[12]}>
        <Controller
          name="bumonId"
          control={control}
          disabled={editable ? false : true}
          render={({ field }) => (
            <Select {...field} sx={{ width: 250 }}>
              {[selectNone, ...selectOptions.b!].map((opt) => (
                <MenuItem key={opt.id} value={opt.id} sx={opt.id === FAKE_NEW_ID ? { color: grey[600] } : undefined}>
                  {opt.label}
                </MenuItem>
              ))}
            </Select>
          )}
        />
      </FormBox>
      <FormBox formItem={formItems[13]}>
        <Controller
          name="shukeibumonId"
          control={control}
          disabled={editable ? false : true}
          render={({ field }) => (
            <Select {...field} sx={{ width: 250 }}>
              {[selectNone, ...selectOptions.s!].map((opt) => (
                <MenuItem key={opt.id} value={opt.id} sx={opt.id === FAKE_NEW_ID ? { color: grey[600] } : undefined}>
                  {opt.label}
                </MenuItem>
              ))}
            </Select>
          )}
        />
      </FormBox>
      <FormBox formItem={formItems[14]}>
        <CheckboxElement name="dspFlg" control={control} size="medium" disabled={editable ? false : true} />
      </FormBox>
      <FormBox formItem={formItems[15]}>
        <CheckboxElement name="ctnFlg" control={control} size="medium" disabled={editable ? false : true} />
      </FormBox>
      <FormBox formItem={formItems[16]} required>
        <TextFieldElement
          name="regAmt"
          control={control}
          label={editable ? formItems[16].exsample : ''}
          fullWidth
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
          type="number"
          disabled={editable ? false : true}
        />
      </FormBox>
    </MasterDialogFrame>
  );
};
