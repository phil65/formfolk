/** A person's file as a JSON Schema, for editors and models. `checkPerson` knows more: the order of what is worn. */
import { type Field, type Group, isGroup, type JsonSchema, PERSON, type Shape, WEAR } from './shapes.js'

const described = ({ text, usual }: Field | Group) => (usual ? `${text} Left out: ${usual}.` : text)

function objectOf(shape: Shape, needed: readonly string[] = []): JsonSchema {
  const properties = Object.entries(shape).map(([key, entry]) => {
    const schema = isGroup(entry) ? objectOf(entry.fields, entry.needed) : entry.must.schema
    return [key, { ...schema, description: described(entry) }]
  })
  return {
    type: 'object',
    properties: Object.fromEntries(properties),
    ...(needed.length > 0 && { required: [...needed] }),
    additionalProperties: false,
  }
}

function personSchema(): JsonSchema {
  const { properties, ...rest } = objectOf(PERSON)
  const garments = Object.entries(WEAR).flatMap(([sort, shape]) => {
    if (sort === 'bottom') {
      const { pleats: _pleats, ...trouserFields } = shape as typeof WEAR.bottom
      const skirtShape = objectOf(shape, ['kind'])
      const trouserShape = objectOf(trouserFields, ['kind'])
      const setKind = (obj: JsonSchema, kind: string): JsonSchema => {
        const props = obj.properties as Record<string, JsonSchema>
        return { ...obj, properties: { ...props, kind: { ...props.kind, enum: [kind] } } }
      }
      return [setKind(trouserShape, 'trousers'), setKind(skirtShape, 'skirt')]
    }
    return [objectOf(shape, sort === 'custom' ? ['kind', 'from'] : ['kind'])]
  })
  const wear = { ...(properties as Record<string, JsonSchema>).wear, items: { anyOf: garments } }
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: 'Person',
    description: 'A person as text: everything is optional, {} is the average person in plain clothes.',
    ...rest,
    properties: { ...(properties as Record<string, JsonSchema>), wear },
  }
}

const frozen = <T>(value: T): T => {
  if (typeof value === 'object' && value !== null) for (const one of Object.values(value)) frozen(one)
  return Object.freeze(value)
}

/** A schema (draft 2020-12) with every field, what may be in it and what it means. */
export const PERSON_SCHEMA: Readonly<JsonSchema> = frozen(personSchema())
