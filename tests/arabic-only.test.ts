import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

// Screens a therapist can reach must not show Latin text. The files below hold only the
// development design fixtures (shown when DEV and VITE_DEMO_MODE are both set), so they are skipped.
const designFixtures = new Set([
  'Auth.tsx', 'CarePlanInsertion.tsx', 'Chats.tsx', 'Dashboard.tsx', 'DemoClientProfile.tsx',
  'DemoClients.tsx', 'DemoNetworkToggle.tsx', 'HomeworkLibrary.tsx', 'Profile.tsx',
  'SessionDetails.tsx', 'Sessions.tsx', 'Wallet.tsx', 'data.ts',
])
const visibleAttributes = /^(aria-label|title|alt|placeholder|label|detail|mobileTitle|submitLabel|cancelLabel)$/
const latin = /[A-Za-z]/
const arabic = /[\u0600-\u06FF]/
// The only Latin a therapist needs to read: the prefix of a link they must type.
const allowed = /https:\/\//g

function latinCopy(file: string) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const found: string[] = []
  const report = (node: ts.Node, text: string) => {
    if (!latin.test(text.replace(allowed, ''))) return
    const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1
    found.push(`${file}:${line} ${text.trim().slice(0, 80)}`)
  }
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return
    if (ts.isJsxText(node)) report(node, node.text)
    else if (
      ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)
    ) {
      let owner: ts.Node = node.parent
      while (ts.isTemplateSpan(owner) || ts.isTemplateExpression(owner) || ts.isJsxExpression(owner)) owner = owner.parent
      const visibleAttribute = ts.isJsxAttribute(owner) && visibleAttributes.test(owner.name.getText())
      if (visibleAttribute || arabic.test(node.text)) report(node, node.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

describe('Arabic-only therapist dashboard', () => {
  it('has no Latin words in the copy of any screen a therapist can reach', () => {
    const files = readdirSync('src')
      .filter((name) => /\.tsx?$/.test(name) && !designFixtures.has(name))
      .map((name) => join('src', name))
    expect(files.length).toBeGreaterThan(20)
    expect(files.flatMap(latinCopy)).toEqual([])
  })
})
