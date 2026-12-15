import { expect, it } from "vitest"
import { parseInvites } from "./parse-invites"

it("reads names and emails however they're written", () => {
  const { people, problems } = parseInvites(`
    Jo Smith, Jo@Example.com
    "Sam O'Neil" <sam.oneil+photos@example.co.nz>
    pat@example.com\tPat Māori-Jones

    Jo Smith; jo@example.com
  `)
  expect(problems).toEqual([])
  expect(people).toEqual([
    { name: "Jo Smith", email: "jo@example.com" },
    { name: "Sam O'Neil", email: "sam.oneil+photos@example.co.nz" },
    { name: "Pat Māori-Jones", email: "pat@example.com" },
  ])
})

it.each([
  ["Jo Smith", "needs an email address"],
  ["jo@example.com", "needs a name"],
  ["Jo jo@example, Smith", "needs an email address"],
  ["Jo jo@example.com, Sam sam@example.com", "more than one email address"],
  [Array.from({ length: 51 }, (_, i) => `P p${i}@example.com`).join("\n"), "up to 50"],
])("explains what's wrong with %j", (text, problem) => {
  expect(parseInvites(text).problems.join()).toContain(problem)
})
