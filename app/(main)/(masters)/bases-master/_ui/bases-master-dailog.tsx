import { zodResolver } from '@hookform/resolvers/zod';
import { TextFieldElement, useForm } from 'react-hook-form-mui';

import { User } from '@/app/(main)/_lib/types';

import { FormBox } from '../../../_ui/form-box';
import { useMasterDialog } from '../../_lib/use-master-dialog';
import { MasterDialogFrame } from '../../_ui/master-dialog-frame';
import { emptyBase, formItems } from '../_lib/datas';
import { addNewBase, getChosenBase, updateBase } from '../_lib/funcs';
import { BasesMasterDialogSchema } from '../_lib/types';

/**
 * 拠点マスタ詳細ダイアログ
 * @param
 * @returns {JSX.Element} 拠点マスタ詳細ダイアログコンポーネント
 */
export const BasesMasterDialog = ({
  user,
  baseId,
  handleClose,
  refetchBases,
}: {
  user: User;
  baseId: number;
  handleClose: () => void;
  refetchBases: () => void;
}) => {
  /* useForm ----------------------------------------- */
  const form = useForm({
    mode: 'onChange',
    reValidateMode: 'onChange',
    resolver: zodResolver(BasesMasterDialogSchema),
    defaultValues: emptyBase,
  });
  const { control } = form;

  /* 新規・編集・無効化の共通処理 */
  const md = useMasterDialog({
    id: baseId,
    empty: emptyBase,
    form,
    load: () => getChosenBase(baseId),
    add: (data) => addNewBase(data, user?.name ?? ''),
    update: (data) => updateBase(data, baseId, user?.name ?? ''),
    setDelFlg: (values, delFlg) => updateBase({ ...values, delFlg }, baseId, user?.name ?? ''),
    onSaved: refetchBases,
    onClose: handleClose,
  });
  const { editable } = md;

  return (
    <MasterDialogFrame md={md} user={user} title="所属マスタ登録" deleteName={form.watch('shozokuNam')}>
              <FormBox formItem={formItems[0]} required>
                <TextFieldElement
                  name="shozokuNam"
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
