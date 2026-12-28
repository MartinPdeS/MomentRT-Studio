# Repository Coverage

[Full report](https://htmlpreview.github.io/?https://github.com/MartinPdeS/MomentRT-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

| Name                              |    Stmts |     Miss |   Branch |   BrPart |      Cover |   Missing |
|---------------------------------- | -------: | -------: | -------: | -------: | ---------: | --------: |
| momentrt\_studio/\_\_main\_\_.py  |        3 |        3 |        2 |        0 |      0.00% |       3-6 |
| momentrt\_studio/contacts.py      |       49 |        5 |       32 |        5 |     87.65% |50, 58, 60, 63, 78 |
| momentrt\_studio/lab.py           |       89 |        5 |       36 |        5 |     92.00% |59, 90, 97, 101, 110 |
| momentrt\_studio/meshing.py       |       43 |        2 |       20 |        2 |     93.65% |    50, 90 |
| momentrt\_studio/models.py        |       83 |       10 |       58 |       10 |     85.82% |38, 49, 67, 72, 75, 87, 89, 100, 110, 114 |
| momentrt\_studio/server.py        |      119 |       60 |       30 |        4 |     46.31% |60-72, 97-\>99, 104, 109, 119-142, 153, 163-168, 172, 177-191 |
| momentrt\_studio/studio.py        |      232 |       12 |      122 |       14 |     92.66% |69, 82, 106, 111, 113, 149, 190, 193, 304, 316-\>318, 320, 323, 332, 337-\>352 |
| momentrt\_studio/visualization.py |       38 |        0 |        6 |        1 |     97.73% |   74-\>88 |
| momentrt\_studio/worker.py        |       20 |       14 |        0 |        0 |     30.00% |     18-31 |
| **TOTAL**                         |  **678** |  **111** |  **306** |   **41** | **82.72%** |           |

1 file skipped due to complete coverage.


## Setup coverage badge

Below are examples of the badges you can use in your main branch `README` file.

### Direct image

[![Coverage badge](https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/python-coverage-comment-action-data/badge.svg)](https://htmlpreview.github.io/?https://github.com/MartinPdeS/MomentRT-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

This is the one to use if your repository is private or if you don't want to customize anything.

### [Shields.io](https://shields.io) Json Endpoint

[![Coverage badge](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/MartinPdeS/MomentRT-Studio/python-coverage-comment-action-data/endpoint.json)](https://htmlpreview.github.io/?https://github.com/MartinPdeS/MomentRT-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

Using this one will allow you to [customize](https://shields.io/endpoint) the look of your badge.
It won't work with private repositories. It won't be refreshed more than once per five minutes.

### [Shields.io](https://shields.io) Dynamic Badge

[![Coverage badge](https://img.shields.io/badge/dynamic/json?color=brightgreen&label=coverage&query=%24.message&url=https%3A%2F%2Fraw.githubusercontent.com%2FMartinPdeS%2FMomentRT-Studio%2Fpython-coverage-comment-action-data%2Fendpoint.json)](https://htmlpreview.github.io/?https://github.com/MartinPdeS/MomentRT-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

This one will always be the same color. It won't work for private repos. I'm not even sure why we included it.

## What is that?

This branch is part of the
[python-coverage-comment-action](https://github.com/marketplace/actions/python-coverage-comment)
GitHub Action. All the files in this branch are automatically generated and may be
overwritten at any moment.