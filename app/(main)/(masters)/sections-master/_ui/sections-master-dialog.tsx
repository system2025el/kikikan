import { zodResolver } from '@hookform/resolvers/zod';
import { TextFieldElement, useForm } from 'react-hook-form-mui';

import { User } from '@/app/(main)/_lib/types';

import { FormBox } from '../../../_ui/form-box';
import { useMasterDialog } from '../../_lib/use-master-dialog';
import { MasterDialogFrame } from '../../_ui/master-dialog-frame';
import { emptySection, formItems } from '../_lib/datas';
import { addNewSection, getChosenSection, updateSection } from '../_lib/funcs';
import { SectionsMasterDialogSchema } from '../_lib/types';

/**
 * 部門マスタ詳細ダイアログ
 * @param
 * @returns {JSX.Element} 部門マスタ詳細ダイアログコンポーネント
 */
export const SectionsMasterDialog = ({
  user,
  sectionId,
  handleClose,
  refetchSections,
}: {
  user: User;
  sectionId: number;
  handleClose: () => void;
  refetchSections: () => void;
}) => {
  /* useForm ----------------------------------------- */
  const form = useForm({
    mode: 'onChange',
    reValidateMode: 'onChange',
    resolver: zodResolver(SectionsMasterDialogSchema),
    defaultValues: emptySection,
  });
  const { control } = form;

  /* 新規・編集・無効化の共通処理 */
  const md = useMasterDialog({
    id: sectionId,
    empty: emptySection,
    form,
    load: () => getChosenSection(sectionId),
    add: (data) => addNewSection(data, user?.name ?? ''),
    update: (data) => updateSection(data, sectionId, user?.name ?? ''),
    setDelFlg: (values, delFlg) => updateSection({ ...values, delFlg }, sectionId, user?.name ?? ''),
    onSaved: refetchSections,
    onClose: handleClose,
  });
  const { editable } = md;

  return (
    <MasterDialogFrame md={md} user={user} title="部門マスタ登録" deleteName={form.watch('sectionNam')}>
      <FormBox formItem={formItems[0]} required>
        <TextFieldElement
          name="sectionNam"
          control={control}
          label={editable ? formItems[0].exsample : ''}
          fullWidth
          sx={{ maxWidth: '90%' }}
          disabled={editable ? false : true}
        />
      </FormBox>
      <FormBox formItem={formItems[1]} required>
        <TextFieldElement
          name="sectionNamShort"
          control={control}
          label={editable ? formItems[1].exsample : ''}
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
