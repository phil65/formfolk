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
  const setKinds = (obj: JsonSchema, kinds: readonly string[]): JsonSchema => {
    const props = obj.properties as Record<string, JsonSchema>
    return { ...obj, properties: { ...props, kind: { ...props.kind, enum: [...kinds] } } }
  }
  const garments = Object.entries(WEAR).flatMap(([sort, shape]) => {
    if (sort === 'top') {
      const { open: _open, ...closedFields } = shape as typeof WEAR.top
      return [
        setKinds(objectOf(closedFields, ['kind']), ['shirt', 'sweater']),
        setKinds(objectOf(shape, ['kind']), ['jacket', 'coat']),
      ]
    }
    if (sort === 'bottom') {
      const { pleats: _pleats, ...trouserFields } = shape as typeof WEAR.bottom
      return [setKinds(objectOf(trouserFields, ['kind']), ['trousers']), setKinds(objectOf(shape, ['kind']), ['skirt'])]
    }
    if (sort === 'shoes') {
      const { shaft: _shaft, ...lowFields } = shape as typeof WEAR.shoes
      return [
        setKinds(objectOf(lowFields, ['kind']), ['shoes', 'sandals']),
        setKinds(objectOf(shape, ['kind']), ['boots']),
      ]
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
