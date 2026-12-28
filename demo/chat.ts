import type { AcpChat } from 'acp-web/ui'

/** What the page lets an agent do: the same as a person at the keyboard. */
export interface Desk {
  /** The person's text as it is in the editor. */
  text(): string
  /** Puts a text into the editor and grows it. Answers what is wrong with it, or what grew. */
  write(text: string): Promise<string>
  /** A picture of the person as a PNG data URL: now, or at a second of the person's clock. */
  picture(view: string, at?: number): Promise<string>
  /** Gives the person orders; answers what they will do and until when. */
  act(orders: readonly unknown[]): string
  /** The format's reference (docs/format.md). */
  format: string
  /** How orders are written. */
  orders: string
  views: readonly string[]
}

const PROMPT = (
  desk: Desk,
) => `You write people for formfolk: a person is a small YAML text, and the page grows a 3D figure from it.
Work like this: read the text (get_person), write the whole new text (set_person), read what it answers, then look at a
picture (look) before you say you are done. A picture tells you what the text does not: change the text until the person
looks like what was asked for. Write few fields: what is left out follows from the rest.

The person can also be told what to do (act): that is not part of the text, it only shows how they move. An answer
names the second something is over; a picture (look) at a second shows them then, so a walk can be checked in stills.

${desk.format}

## Orders

${desk.orders}`

function tools(desk: Desk) {
  const image = async (view: string, at?: number) => {
    const url = await desk.picture(view, at)
    return { type: 'image' as const, data: url.slice(url.indexOf(',') + 1), mimeType: 'image/png' }
  }
  return [
    {
      name: 'get_person',
      description: "The person's text (YAML) as it is in the editor.",
      handler: () => desk.text(),
    },
    {
      name: 'set_person',
      description:
        'Replaces the text of the person (the whole YAML) and grows the figure. Answers what is wrong with it and what to write instead, or the measures of what grew.',
      inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
      handler: ({ text }: Record<string, unknown>) => desk.write(String(text ?? '')),
    },
    {
      name: 'look',
      description: `A picture of the person: as they are now, or with \`at\` as they will be at that second of the page's clock (act answers seconds). Views: ${desk.views.join(', ')}.`,
      inputSchema: {
        type: 'object',
        properties: { view: { type: 'string', enum: [...desk.views] }, at: { type: 'number' } },
      },
      handler: async ({ view, at }: Record<string, unknown>) => {
        const name = desk.views.includes(String(view)) ? String(view) : desk.views[0]!
        const second = typeof at === 'number' ? at : undefined
        const when = second === undefined ? 'now' : `at ${second} s`
        return [await image(name, second), { type: 'text' as const, text: `The ${name} view, ${when}.` }]
      },
    },
    {
      name: 'act',
      description: `Tells the person what to do on the page, to see them move; not part of the text. Answers what each order will do and the second it is over.\n${desk.orders}`,
      inputSchema: {
        type: 'object',
        properties: {
          orders: { type: 'array', items: { type: 'object' }, description: 'Orders, in the order they are given.' },
        },
        required: ['orders'],
      },
      handler: ({ orders }: Record<string, unknown>) => desk.act(Array.isArray(orders) ? orders : [orders]),
    },
  ]
}

/** The chat beside the person, loaded on its first use. */
export async function openChat(host: HTMLElement, desk: Desk): Promise<AcpChat> {
  const { mountAcpChat } = await import('acp-web/ui')
  return mountAcpChat(host, {
    title: 'Person agent',
    systemPrompt: () => PROMPT(desk),
    tools: tools(desk),
    attachments: [{ label: 'Send view', capture: () => desk.picture(desk.views[0]!) }],
    starterPrompts: [
      { label: 'A baker', prompt: 'Make a stout, friendly baker in his fifties with rolled-up sleeves.' },
      { label: 'A cartoon girl', prompt: 'Make a small cartoon woman with a big head, large eyes and a red bob.' },
      {
        label: 'Walk and wave',
        prompt: 'Let this person walk three metres, turn round, wave and say hello. Check it in pictures.',
      },
      {
        label: 'Taller, slimmer',
        prompt: 'Make this person 10 cm taller and slimmer at the waist, and keep the rest.',
      },
    ],
    placeholder: 'Describe a person…',
    storageKey: 'formfolk:chat:v1',
  })
}
