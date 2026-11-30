'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CheckboxElement, TextFieldElement, useForm } from 'react-hook-form-mui';

import { User } from '@/app/(main)/_lib/types';
import { FormBox } from '@/app/(main)/_ui/form-box';

import { useMasterDialog } from '../../_lib/use-master-dialog';
import { MasterDialogFrame } from '../../_ui/master-dialog-frame';
import { emptyLoc, formItems } from '../_lib/datas';
import { addNewLoc, getChosenLoc, updateLoc } from '../_lib/funcs';
import { LocsMasterDialogSchema } from '../_lib/types';

/**
 * 公演場所マスタの詳細ダイアログ
 * @param
 * @returns {JSX.Element} 公演場所マスタの詳細ダイアログコンポーネント
 */
export const LocationsMasterDialog = ({
  user,
  locationId,
  handleClose,
  refetchLocs,
}: {
  user: User;
  locationId: number;
  handleClose: () => void;
  refetchLocs: () => Promise<void>;
}) => {
  /* useForm ----------------------------------------- */
  const form = useForm({
    mode: 'onChange',
    reValidateMode: 'onChange',
    defaultValues: emptyLoc,
    resolver: zodResolver(LocsMasterDialogSchema),
  });
  const { control } = form;

  /* 新規・編集・無効化の共通処理 */
  const md = useMasterDialog({
    id: locationId,
    empty: emptyLoc,
    form,
    load: () => getChosenLoc(locationId),
    add: (data) => addNewLoc(data, user?.name ?? ''),
    update: (data) => updateLoc(data, locationId, user?.name ?? ''),
    setDelFlg: (values, delFlg) => updateLoc({ ...values, delFlg }, locationId, user?.name ?? ''),
    onSaved: refetchLocs,
    onClose: handleClose,
  });
  const { editable } = md;

  return (
    <MasterDialogFrame md={md} user={user} title="公演場所マスタ登録" deleteName={form.watch('locNam')}>
      <FormBox formItem={formItems[0]} required>
        <TextFieldElement
          name="locNam"
          control={control}
          label={editable ? formItems[0].exsample : ''}
          fullWidth
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[1]} required>
        <TextFieldElement
          name="kana"
          control={control}
          label={editable ? formItems[1].exsample : ''}
          fullWidth
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>

      {/* <Grid2>
                <FormBox formItem={formItems[2]}>
                  <CheckboxElement name="delFlg" control={control} size="medium" disabled={editable ? false : true} />
                </FormBox>
              </Grid2> */}
      <FormBox formItem={formItems[3]}>
        <TextFieldElement
          name="adrPost"
          control={control}
          label={editable ? formItems[3].exsample : ''}
          fullWidth
          sx={{ width: 200 }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[4]}>
        <TextFieldElement
          name="adrShozai"
          control={control}
          label={editable ? formItems[4].exsample : ''}
          fullWidth
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[5]}>
        <TextFieldElement
          name="adrTatemono"
          control={control}
          label={editable ? formItems[5].exsample : ''}
          fullWidth
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[6]}>
        <TextFieldElement
          name="adrSonota"
          control={control}
          label={editable ? formItems[6].exsample : ''}
          fullWidth
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[7]}>
        <TextFieldElement
          name="tel"
          control={control}
          label={editable ? formItems[7].exsample : ''}
          fullWidth
          sx={{ width: 200 }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[8]}>
        <TextFieldElement
          name="telMobile"
          control={control}
          label={editable ? formItems[8].exsample : ''}
          fullWidth
          sx={{ width: 200 }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[9]}>
        <TextFieldElement
          name="fax"
          control={control}
          label={editable ? formItems[9].exsample : ''}
          fullWidth
          sx={{ width: 200 }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[10]}>
        <TextFieldElement
          name="mail"
          control={control}
          label={editable ? formItems[10].exsample : ''}
          fullWidth
          sx={{ maxWidth: '90%' }}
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
        <CheckboxElement name="dspFlg" control={control} size="medium" disabled={editable ? false : true} />
      </FormBox>
    </MasterDialogFrame>
  );
};
