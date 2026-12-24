import { useTranslation } from 'react-i18next'
import { BottomSheet } from '../../ui/components/BottomSheet'
import { ChoiceChips } from '../../ui/components/ChoiceChips'
import { DuoButton } from '../../ui/components/DuoButton'
import {
  DEFAULT_WORDS_FILTER,
  isWordsFilterActive,
  type WordCategoryFilter,
  type WordLevelFilter,
  type WordSort,
  type WordsFilterState,
} from './wordsFilter'

const LEVELS: readonly WordLevelFilter[] = ['all', 'A0', 'A1', 'A2']
const CATEGORIES: readonly WordCategoryFilter[] = ['all', 'en', 'ett', 'verb', 'other']
const SORTS: readonly WordSort[] = ['course', 'alphabet', 'weak', 'recent']

export interface WordsFilterSheetProps {
  open: boolean
  value: WordsFilterState
  resultCount: number
  onChange: (value: WordsFilterState) => void
  onClose: () => void
}

export function WordsFilterSheet({
  open,
  value,
  resultCount,
  onChange,
  onClose,
}: WordsFilterSheetProps) {
  const { t } = useTranslation()
  return (
    <BottomSheet open={open} title={t('words.filterSheet.title')} onClose={onClose}>
      <ChoiceChips
        label={t('words.filterSheet.level')}
        options={LEVELS.map((id) => ({
          id,
          label: id === 'all' ? t('words.filterSheet.anyLevel') : id,
        }))}
        value={value.level}
        onChange={(level) => onChange({ ...value, level })}
      />
      <ChoiceChips
        label={t('words.filterSheet.category')}
        options={CATEGORIES.map((id) => ({
          id,
          label: t(`words.filterSheet.categories.${id}`),
        }))}
        value={value.category}
        onChange={(category) => onChange({ ...value, category })}
      />
      <ChoiceChips
        label={t('words.filterSheet.sort')}
        options={SORTS.map((id) => ({ id, label: t(`words.filterSheet.sorts.${id}`) }))}
        value={value.sort}
        onChange={(sort) => onChange({ ...value, sort })}
      />
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <DuoButton
          variant="neutral"
          disabled={!isWordsFilterActive(value)}
          onClick={() => onChange(DEFAULT_WORDS_FILTER)}
        >
          {t('words.filterSheet.reset')}
        </DuoButton>
        <DuoButton variant="green" onClick={onClose}>
          {t('words.filterSheet.show', { count: resultCount })}
        </DuoButton>
      </div>
    </BottomSheet>
  )
}
