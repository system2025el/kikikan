import { zodResolver } from '@hookform/resolvers/zod';
import DeleteIcon from '@mui/icons-material/Delete';
import { Box, Button, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { TextFieldElement } from 'react-hook-form-mui';

import { permission } from '@/app/(main)/_lib/permission';
import { User } from '@/app/(main)/_lib/types';
import { FormBox } from '@/app/(main)/_ui/form-box';

import { useMasterDialog } from '../../_lib/use-master-dialog';
import { MasterDialogFrame } from '../../_ui/master-dialog-frame';
import { emptyIsshiki, formItems } from '../_lib/datas';
import { addNewIsshiki, getChosenIsshiki, updateIsshiki, updIsshikiDelFlg } from '../_lib/funcs';
import { IsshikisMasterDialogSchema, IsshikisMasterDialogValues } from '../_lib/types';
import { EqptIsshikiSelectionDialog } from './eqtp-selection-dialog';

/**
 * 一式マスタ詳細ダイアログ
 * @param
 * @returns {JSX.Element} 一式マスタ詳細ダイアログコンポーネント
 */
export const IsshikisMasterDialog = ({
  user,
  isshikiId,
  handleClose,
  refetchIsshikis,
}: {
  user: User;
  isshikiId: number;
  handleClose: () => void;
  refetchIsshikis: () => void;
}) => {
  /* useState -------------------------------------- */
  /** 元の一式機材詳細 */
  const [currentIsshikiList, setCurrentIsshikiList] = useState<IsshikisMasterDialogValues>();
  /** 機材選択ダイアログ開閉 */
  const [eqSelectOpen, setEqSelectOpen] = useState<boolean>(false);

  /* useForm ----------------------------------------- */
  const form = useForm({
    mode: 'onChange',
    reValidateMode: 'onChange',
    resolver: zodResolver(IsshikisMasterDialogSchema),
    defaultValues: emptyIsshiki,
  });
  const { control, watch, setValue } = form;

  const kizaisField = useFieldArray({ control, name: 'kizaiList' });

  const kizaiList = watch('kizaiList');

  /* 新規・編集・無効化の共通処理 */
  const md = useMasterDialog({
    id: isshikiId,
    empty: emptyIsshiki,
    form,
    load: async () => {
      const isshiki = await getChosenIsshiki(isshikiId);
      if (isshiki) setCurrentIsshikiList(isshiki);
      return isshiki;
    },
    add: (data) => addNewIsshiki(data, user?.name ?? ''),
    update: (data) => updateIsshiki(data, currentIsshikiList ?? emptyIsshiki, isshikiId, user?.name ?? ''),
    setDelFlg: (_values, delFlg) => updIsshikiDelFlg(isshikiId, delFlg, user?.name ?? ''),
    onSaved: refetchIsshikis,
    onClose: handleClose,
  });
  const { editable } = md;

  return (
    <MasterDialogFrame md={md} user={user} title="一式マスタ登録" deleteName={form.watch('isshikiNam')}>
      <FormBox formItem={formItems[0]} required>
        <TextFieldElement
          name="isshikiNam"
          control={control}
          label={editable ? formItems[0].exsample : ''}
          fullWidth
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      {/* <FormBox formItem={formItems[1]} required>
                <TextFieldElement
                  name="regAmt"
                  control={control}
                  label={editable ? formItems[1].exsample : ''}
                  fullWidth
                  sx={{
                    width: 150,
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
              </FormBox> */}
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
      <FormBox formItem={formItems[3]} align="baseline">
        <Box width={'100%'} border={1} borderColor={'divider'} p={1}>
          <Button
            onClick={() => setEqSelectOpen(true)}
            disabled={editable ? false : true || !((user?.permission.masters ?? 0) & permission.mst_upd)}
          >
            機材選択
          </Button>
          <EqptIsshikiSelectionDialog
            open={eqSelectOpen}
            isshikiId={isshikiId}
            currentEqptList={kizaiList}
            setOpen={setEqSelectOpen}
            setValue={setValue}
          />

          {kizaisField.fields.map((d, index) => (
            <Stack key={d.id} sx={{ width: '100%', my: 0.5 }}>
              <Button
                color="error"
                sx={{ paddingX: 1, paddingY: 0, minWidth: 0 }}
                onClick={() => {
                  kizaisField.remove(index);
                }}
                disabled={editable ? false : true || !((user?.permission.masters ?? 0) & permission.mst_upd)}
              >
                <DeleteIcon fontSize="small" />
              </Button>
              <Typography whiteSpace={'nowrap'} sx={{ overflow: 'hidden', textOverflow: 'ellipsis', width: '65%' }}>
                {kizaiList[index].nam}
              </Typography>
              <TextFieldElement name={`kizaiList.${index}.mem`} control={control} disabled={editable ? false : true} />
            </Stack>
          ))}
        </Box>
      </FormBox>
    </MasterDialogFrame>
  );
};
