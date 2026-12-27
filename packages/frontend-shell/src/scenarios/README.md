# scenarios

Scenarios of a page: a module ships fake backends for its pages, and the user picks one (or the real backend) in the top bar. Loaded only in development or with `--scenarios`.

- `session/`: loading the scenarios of a page and holding the choice.
- `fetching/`: answering requests from the chosen scenario.
- `controls/`: the flask control of the top bar.
