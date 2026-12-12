export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-empty': [2, 'never'],
    'scope-enum': [
      2,
      'always',
      ['core', 'main', 'preload', 'ui', 'app', 'repo', 'ci', 'docs', 'design'],
    ],
    'body-max-line-length': [0],
  },
};
