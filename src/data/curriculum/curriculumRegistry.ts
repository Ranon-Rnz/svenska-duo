import type {
  CefrLevel,
  CourseSection,
  CourseUnit,
  CurriculumBundle,
  LessonNodeSpec,
  Lexeme,
  MinimalPair,
  SoundItem,
} from '../../core/types/domain'
import rawSectionA0 from './section-a0-alphabet.json'
import rawSectionA1 from './section-a1-starter.json'
import rawSectionA1Expansion from './section-a1-expansion.json'
import rawSectionA2 from './section-a2-core.json'

export interface SectionRegistrySlot {
  id: string
  order: number
  cefr: CefrLevel
  available: boolean
  titleKey: string
  subtitleKey: string
}

export const CURRICULUM_SECTION_SLOTS: readonly SectionRegistrySlot[] = [
  {
    id: 'sec0',
    order: 0,
    cefr: 'A0',
    available: true,
    titleKey: 'learn.sections.sec0Title',
    subtitleKey: 'learn.sections.sec0Subtitle',
  },
  {
    id: 'sec1',
    order: 1,
    cefr: 'A1',
    available: true,
    titleKey: 'learn.sections.sec1Title',
    subtitleKey: 'learn.sections.sec1Subtitle',
  },
  {
    id: 'sec2',
    order: 2,
    cefr: 'A2',
    available: true,
    titleKey: 'learn.sections.sec2Title',
    subtitleKey: 'learn.sections.sec2Subtitle',
  },
  {
    id: 'sec3',
    order: 3,
    cefr: 'B1',
    available: false,
    titleKey: 'learn.sections.sec3Title',
    subtitleKey: 'learn.sections.sec3Subtitle',
  },
] as const

const SECTION_A0_BUNDLE = rawSectionA0 as CurriculumBundle
const SECTION_A1_BUNDLE = rawSectionA1 as CurriculumBundle
const SECTION_A1_EXPANSION_BUNDLE = rawSectionA1Expansion as CurriculumBundle
const SECTION_A2_BUNDLE = rawSectionA2 as CurriculumBundle

const MERGED_SEC1: CourseSection = {
  ...SECTION_A1_BUNDLE.sections[0],
  units: [
    ...SECTION_A1_BUNDLE.sections[0].units,
    ...SECTION_A1_EXPANSION_BUNDLE.sections[0].units,
  ].sort((a, b) => a.order - b.order),
}

export const MERGED_SEC2: CourseSection = {
  ...SECTION_A2_BUNDLE.sections[0],
  units: [...SECTION_A2_BUNDLE.sections[0].units].sort(
    (a, b) => a.order - b.order,
  ),
}

export const MERGED_SECTIONS: CourseSection[] = [
  ...SECTION_A0_BUNDLE.sections,
  MERGED_SEC1,
  MERGED_SEC2,
]

export const MERGED_CURRICULUM_BUNDLE: CurriculumBundle = {
  version: 2,
  curriculumId: 'svenska-a0-a2-v2',
  sections: MERGED_SECTIONS,
  lexemes: [
    ...SECTION_A1_BUNDLE.lexemes,
    ...SECTION_A1_EXPANSION_BUNDLE.lexemes,
    ...SECTION_A2_BUNDLE.lexemes,
    ...SECTION_A0_BUNDLE.lexemes,
  ],
  minimalPairs: [
    ...SECTION_A1_BUNDLE.minimalPairs,
    ...SECTION_A1_EXPANSION_BUNDLE.minimalPairs,
    ...SECTION_A2_BUNDLE.minimalPairs,
    ...SECTION_A0_BUNDLE.minimalPairs,
  ],
}

export const MERGED_UNITS: CourseUnit[] = MERGED_SECTIONS.flatMap(
  (section) => section.units,
)

export const MERGED_NODES: LessonNodeSpec[] = MERGED_UNITS.flatMap(
  (unit) => unit.nodes,
)

export const MERGED_LEXEMES: Lexeme[] = MERGED_CURRICULUM_BUNDLE.lexemes

export const SOUND_ITEMS_BY_ID: ReadonlyMap<string, SoundItem> = new Map(
  (SECTION_A0_BUNDLE.soundItems ?? []).map((item) => [item.id, item]),
)

export const MERGED_MINIMAL_PAIRS: MinimalPair[] =
  MERGED_CURRICULUM_BUNDLE.minimalPairs
