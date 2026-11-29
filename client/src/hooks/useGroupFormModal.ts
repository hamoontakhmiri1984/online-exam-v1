import { useState } from 'react';
import type { Group } from '../api/groupApi';
import { GROUP_CARD_DEFAULT_COLOR, type GroupCardColor } from '../constants/groupCardColors';
import type { Category } from '../constants/categories';

type GroupInput = Omit<Group, 'id' | 'joinCode'>;

type UseGroupFormModalParams = {
  instructorId: string;
  isAdmin?: boolean;
  addItem: (input: GroupInput) => Promise<unknown>;
  updateItem: (id: string, input: GroupInput) => Promise<unknown>;
};

function useGroupFormModal({
  instructorId,
  isAdmin = false,
  addItem,
  updateItem,
}: UseGroupFormModalParams) {
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Category | ''>('');
  const [studentIds, setStudentIds] = useState<string[]>([]);
  const [cardColor, setCardColor] = useState<GroupCardColor>(GROUP_CARD_DEFAULT_COLOR);
  const [selectedInstructorId, setSelectedInstructorId] = useState(isAdmin ? '' : instructorId);
  const [validationError, setValidationError] = useState<string | null>(null);

  function openAdd() {
    setEditingId(null);
    setName('');
    setCategory('');
    setStudentIds([]);
    setCardColor(GROUP_CARD_DEFAULT_COLOR);
    setSelectedInstructorId(isAdmin ? '' : instructorId);
    setValidationError(null);
    setIsOpen(true);
  }

  function openEdit(group: Group) {
    setEditingId(group.id);
    setName(group.name);
    setCategory(group.category);
    setStudentIds(group.studentIds);
    setCardColor(group.cardColor ?? GROUP_CARD_DEFAULT_COLOR);
    setSelectedInstructorId(group.instructorId);
    setValidationError(null);
    setIsOpen(true);
  }

  function close() {
    setIsOpen(false);
  }

  function toggleStudent(studentId: string) {
    setStudentIds((prev) =>
      prev.includes(studentId)
        ? prev.filter((id) => id !== studentId)
        : [...prev, studentId]
    );
  }

  function getValidationError(
    nextName = name,
    nextCategory = category,
    nextInstructorId = selectedInstructorId,
  ) {
    if (nextName.trim().length < 2) return 'نام گروه باید حداقل دو حرف داشته باشد.';
    if (!nextCategory) return 'دسته‌بندی را انتخاب کنید.';
    if (isAdmin && !nextInstructorId) return 'مدرس مسئول گروه را انتخاب کنید.';
    return null;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    const invalid = getValidationError();
    if (invalid) {
      setValidationError(invalid);
      return;
    }

    const groupData: GroupInput = {
      name: name.trim(),
      category,
      instructorId: isAdmin ? selectedInstructorId : instructorId,
      studentIds,
      cardColor,
    };

    const saved = editingId
      ? await updateItem(editingId, groupData)
      : await addItem(groupData);

    // Keep the form open when the mutation fails.
    if (saved) {
      setIsOpen(false);
    }
  }

  return {
    isOpen,
    editingId,
    name,
    setName: (value: string) => {
      setName(value);
      if (validationError) setValidationError(getValidationError(value));
    },
    category,
    setCategory: (value: Category | '') => {
      setCategory(value);
      if (validationError) setValidationError(getValidationError(name, value));
    },
    studentIds,
    toggleStudent,
    cardColor,
    setCardColor,
    selectedInstructorId,
    setSelectedInstructorId: (value: string) => {
      setSelectedInstructorId(value);
      if (validationError) setValidationError(getValidationError(name, category, value));
    },
    validationError,
    dismissValidationError: () => setValidationError(null),
    openAdd,
    openEdit,
    close,
    handleSubmit,
  };
}

export default useGroupFormModal;
