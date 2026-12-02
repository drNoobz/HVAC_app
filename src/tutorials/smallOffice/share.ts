import type { TutorialSection } from '../types';

export const SHARE: TutorialSection = {
  id: 'share',
  title: 'Schedule and files',
  summary: 'The project as tables, downloads and print; and how to keep your projects safe.',
  minutes: 4,
  steps: [
    {
      id: 'schedule',
      title: 'Open the Schedule',
      image: '18a-schedule.webp',
      alt: 'The Schedule, at its overview',
      intro: 'The Schedule is the whole project as tables: what is in it, how much, and where. It makes itself from what you placed.',
      callouts: [
        'Click **Schedule**.',
        'Pick a table. They follow the phases, with the **Bill of materials** last. An orange dot means something in that table needs fixing. **Search all tables** finds a tag, a space or a product in all of them.',
        '**Overview** has one card for each table. Click a card to open its table.',
        '**To fix** lists rows with something missing or wrong. Click one to go to it.',
      ],
      after: [{ kind: 'p', text: 'Every number is a planning assumption. The note at the foot of each table says so.' }],
    },
    {
      id: 'table',
      title: 'Work in a table',
      image: '18b-table.webp',
      alt: 'The diffusers and grilles table, with SD-2 picked',
      callouts: [
        'Click a row. Its settings open on the right, the same as in Build, and what you change there changes the project.',
        '**Show on plan** or **Show in 3D** goes to it. Coming back to Schedule, its row is still picked.',
        '**Group by** sorts the rows into groups with their totals. Click a column heading to sort, and a second time to turn it round.',
        '**Columns** shows or hides columns. Each table remembers how you left it.',
        '**Download** saves the table as you see it, for Excel or as CSV. **Print** asks which tables to print. For a PDF, choose **Save as PDF** in the print window.',
      ],
      after: [
        {
          kind: 'p',
          text: 'In the **Bill of materials**, click a line to see every item it counts, then one of them to open it. Duct lengths are lengths on plan: risers are not measured.',
        },
        {
          kind: 'p',
          text: 'The **Ventilation** table has one row for each space: its people, the outdoor air and exhaust its use asks for, what it gets and from which unit, and whether that is enough.',
        },
        {
          kind: 'p',
          text: 'The **Design loads** table has each space’s cooling and heating, its hours of use and the month and hour of its worst cooling. Its total adds up each space’s own peak, which is more than the building needs at once. **Air at design** has each unit’s air entering and leaving, its coil load against its capacity, and any reheat.',
        },
      ],
    },
    {
      id: 'share',
      title: 'Share the results',
      image: '18-export.webp',
      alt: 'The Export menu',
      callouts: [
        'Open **Export**, on any tab.',
        '**Project file** saves the whole project, to open again here or in another browser. **All schedules, Excel** is one workbook with a sheet for each table. **All schedules, CSV** is the same in one text file. **Print schedules** asks which tables to print.',
      ],
    },
    {
      id: 'safe',
      title: 'Keep your projects safe',
      image: '19-projects.webp',
      alt: 'The start page with a project’s menu open',
      intro: 'Projects are kept in this browser only: clearing its data deletes them. **‹ Projects** at the top left goes to the start page, where you can keep copies.',
      callouts: [
        '**Back up all** saves every project and saved template in one file.',
        '**Open file** opens a project file or a backup. It never replaces a project that is here: one with the same name is numbered.',
        '**⋯** beside a project: **Duplicate** makes a second one to try things in, **Save project file** saves just this one, and **Delete** asks first. A deleted project can’t be brought back.',
      ],
      after: [
        { kind: 'p', text: 'A project can be open in two tabs: each shows what the other saves. **Undo** still works after going back to the start page, until you close or reload the page.' },
        { kind: 'p', text: 'A project file holds the figures of your own Library items that it uses, but not their pictures and STP models. **Back up the Library** saves those.' },
      ],
    },
  ],
};
