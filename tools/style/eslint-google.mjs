/**
 * @fileoverview A local ESLint plugin with the one Google style rule that
 * ESLint's own `curly` cannot express exactly.
 */

/**
 * Braces around every control statement body (Google JS style 4.1.1), except
 * a simple `if` without `else` that fits on one line. The fix wraps the body
 * in braces; `npm run style:fix` then lets clang-format lay it out.
 * @type {!Object}
 */
const curly = {
  meta: {
    type: 'layout',
    fixable: 'code',
    schema: [],
    messages: {braces: 'Braces are required around this body.'},
  },
  create(context) {
    const source = context.sourceCode;
    /**
     * Reports a body that needs braces.
     * @param {!Object} body The statement after `if`, `else` or a loop head.
     */
    function need(body) {
      context.report({
        node: body,
        messageId: 'braces',
        fix: (fixer) =>
            fixer.replaceText(body, '{' + source.getText(body) + '}'),
      });
    }
    /**
     * Whether a statement may stand without braces.
     * @param {?Object} body
     * @return {boolean}
     */
    const braced = (body) => !body || body.type === 'BlockStatement';
    const loop = (node) => {
      if (!braced(node.body)) need(node.body);
    };
    return {
      IfStatement(node) {
        const isElseIf = node.parent.type === 'IfStatement' &&
            node.parent.alternate === node;
        const oneLine = !node.alternate && !isElseIf &&
            node.loc.start.line === node.loc.end.line;
        if (!braced(node.consequent) && !oneLine) need(node.consequent);
        if (node.alternate && node.alternate.type !== 'IfStatement' &&
            !braced(node.alternate)) {
          need(node.alternate);
        }
      },
      ForStatement: loop,
      ForInStatement: loop,
      ForOfStatement: loop,
      WhileStatement: loop,
      DoWhileStatement: loop,
    };
  },
};

export default {rules: {curly}};
