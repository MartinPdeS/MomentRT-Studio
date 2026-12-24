# Repository Coverage

[Full report](https://htmlpreview.github.io/?https://github.com/MartinPdeS/MomentRT-Studio/blob/python-coverage-comment-action-data/htmlcov/index.html)

| Name                              |    Stmts |     Miss |   Branch |   BrPart |      Cover |   Missing |
|---------------------------------- | -------: | -------: | -------: | -------: | ---------: | --------: |
| momentrt\_studio/\_\_main\_\_.py  |        3 |        3 |        2 |        0 |      0.00% |       3-6 |
| momentrt\_studio/contacts.py      |       49 |        5 |       32 |        5 |     87.65% |50, 58, 60, 63, 78 |
| momentrt\_studio/meshing.py       |       45 |        2 |       22 |        2 |     94.03% |    52, 97 |
| momentrt\_studio/models.py        |       85 |       11 |       58 |       11 |     84.62% |39, 50, 67, 72, 75, 87, 89, 100, 108, 111, 115 |
| momentrt\_studio/server.py        |      119 |       60 |       30 |        4 |     46.31% |51-63, 88-\>90, 95, 100, 110-133, 144, 154-159, 163, 168-182 |
| momentrt\_studio/studio.py        |      194 |       11 |      106 |       12 |     92.33% |73, 97, 102, 104, 140, 181, 184, 267, 276, 279, 288, 293-\>308 |
| momentrt\_studio/visualization.py |       42 |        0 |       12 |        1 |     98.15% |   78-\>92 |
| momentrt\_studio/worker.py        |       20 |       14 |        0 |        0 |     30.00% |     18-31 |
| **TOTAL**                         |  **559** |  **106** |  **262** |   **35** | **80.63%** |           |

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