import type { TutorialSection } from '../types';

export const PICTURES: TutorialSection = {
  id: 'pictures',
  title: 'Pictures and STP models',
  summary: 'Give items their own 2D image and 3D model.',
  minutes: 3,
  steps: [
    {
      id: 'pictures',
      title: 'Give items their own image and STP model',
      intro: 'Each item starts with the 2D symbol and 3D model of its type. Open **Items and pictures** in the database’s row, then click an item’s 2D or 3D picture. Built-in products in **Space equipment** and **System equipment** can be changed the same way.',
      image: '04-pictures.webp',
      alt: 'Choosing the 3D model of an item',
      callouts: [
        'Switch between the **2D picture** and the **3D model**.',
        'Add your own: an image (SVG, PNG, JPG) for 2D, or an **STP** file (.stp, .step) for 3D. Your file is read in this browser and sent nowhere.',
        'Pick one of your files, or **Usual** to go back.',
        'Or use a built-in symbol or STP model.',
        'What the item looks like now. For your own STP file, set which way is up, how it is turned, and whether it keeps its shape. **Use the model’s size** gives the item the size of the file. **Download STP** saves the model.',
      ],
      after: [
        { kind: 'p', text: '**Many at once:** drop all your images and STP files on **Your databases**. Each goes to the item whose ID, model or name is the file’s name, or whose row names the file (columns **2D picture file** and **3D model file** of the template).' },
        { kind: 'p', text: 'A black line drawing takes the plan’s colour, so it reads in both themes. A photo is shown as it is.' },
      ],
    },
  ],
};
