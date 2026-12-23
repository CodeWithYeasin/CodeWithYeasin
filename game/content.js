/* ══════════════════════════════════════════════════════════════════════════
   NIGHT SHIFT: everything a visitor reads is in this file.
   Change the words here and refresh. No build step, no other file to touch.
   ══════════════════════════════════════════════════════════════════════════ */
window.GAME_CONTENT = {

  title: 'Night Shift',
  titleBangla: 'নাইট শিফট',
  intro:
    "It's 3 am and Yeasin's contribution graph is dark. Take the CNG out, light it up square by square, " +
    'and find out who he is before the sun comes up.',

  // The four districts. `lines` pop up one at a time while you play, `card` opens when you finish.
  districts: {

    origin: {
      name: 'Origin', bangla: 'শুরু',
      task: 'Collect the five keys', unit: 'keys',
      keys: ['H', 'E', 'L', 'L', 'O'],
      lines: [
        'His first Hello, World ran on a secondhand laptop that shut itself off whenever the fan got tired.',
        'So the loop became: write it, lose it, write it again from memory.',
        'Today he is a final-year CSE student in Bangladesh who trains models and takes systems apart.',
        'The bug he remembers best took eleven hours. He was certain it was the library.',
        'It was his own off-by-one, on line four. He checks his own code first now.',
      ],
      card: {
        heading: 'Hello, World',
        text:
          "That was the beginning: a tired laptop, a program that kept vanishing, and someone stubborn enough to retype it. " +
          'The questions got better around year three. Can a model learn to notice what I missed? ' +
          'Will the system still stand when someone is actively trying to knock it over?',
      },
    },

    arcane: {
      name: 'Arcane', bangla: 'ভাষা',
      task: 'Drive over the letter to write it', unit: '%',
      lines: [
        'BhashaLLM reads handwritten Bangla. You are writing one letter of it, with a CNG.',
        "The BhashaLLM paper is on IEEE Xplore, from IS'26.",
        'Right now he is researching RetiVerify, which screens eye scans for diabetic retinopathy.',
      ],
      card: {
        heading: 'It reads ব',
        text:
          'Bangla handwriting is hard for machines: joined letters, a headline stroke running through everything, and a different hand on every page. ' +
          'BhashaLLM is his attempt at it. Around it sit PyTorch, TensorFlow, scikit-learn and OpenCV, plus a rule he learned the slow way: ' +
          'a model with 99% accuracy on a broken dataset is 100% wrong.',
        links: [['BhashaLLM code', 'https://github.com/CodeWithYeasin/bhashallm_handwriting_recognition_system']],
      },
    },

    shadow: {
      name: 'Shadow', bangla: 'ছায়া',
      task: 'Ram the six bugs at speed', unit: 'bugs',
      lines: [
        'Kali, Nmap, Wireshark, Burp Suite. In a lab he owns, on machines he is allowed to touch.',
        'His favourite part is the moment the packet capture contradicts the documentation.',
        '"It works on my machine" is a threat model, not a defense.',
        'He does not win most CTFs. He finishes most of them.',
        '"A model is just another attack surface." He says that a lot.',
        'Poisoned data, adversarial inputs, models that fail quietly: that is the overlap he keeps chasing.',
      ],
      card: {
        heading: 'Nothing left crawling',
        text:
          'Most security work is one question asked earlier than is comfortable: who would want to break this, and what do they get? ' +
          'He is aiming at the place where that question meets machine learning: systems that stay standing when the model itself is under attack.',
      },
    },

    forge: {
      name: 'Forge', bangla: 'কারখানা',
      task: 'Drive through the five gates', unit: 'gates',
      // One gate per project: [name on the gate, what it does, link]
      projects: [
        ['Reviva', 'Brings old and blurry photos and videos back to life.', 'https://github.com/CodeWithYeasin/Reviva'],
        ['EVS', 'Turns Claude, Codex or Gemini CLI into a video editor.', 'https://github.com/CodeWithYeasin/Everything-VideoEditing-Skill-EVS'],
        ['xv6-evolve-alloc', 'An LLM-guided search for better heap allocators in xv6.', 'https://github.com/CodeWithYeasin/xv6-evolve-alloc'],
        ['Forgery detection', 'Finds the parts of a photo that Stable Diffusion painted in.', 'https://github.com/CodeWithYeasin/Image-forgry-detection-and-localization'],
        ['FabricDefect', 'Spots defects in fabric. Live on Hugging Face Spaces.', 'https://github.com/CodeWithYeasin/FabricDefectDetection'],
      ],
      card: {
        heading: 'Five things he shipped',
        text: 'Each gate was a real repo. Open one:',
      },
    },
  },

  beacon: {
    task: 'Drive into the light',
    line: 'All four districts are awake. The tower in the middle is open.',
  },

  ending: {
    heading: 'Good morning.',
    text:
      'That is Md Yeasin Arafat: final-year CSE, Bangladesh, machine learning and security. ' +
      'He is looking for research collaborations, internships and open source work where the two meet. ' +
      "If that's your corner of the world too, say hello.",
    links: [
      ['Email', 'mailto:codewithyeasin@gmail.com'],
      ['GitHub', 'https://github.com/CodeWithYeasin'],
      ['LinkedIn', 'https://www.linkedin.com/in/md-yeasin-arafat-b23484343'],
      ['X', 'https://x.com/CodeWithYeasin'],
      ['Medium', 'https://medium.com/@codewithyeasin'],
      ['YouTube', 'https://www.youtube.com/channel/UCW6pRWGsCDE51qBhliPn4Ow'],
    ],
  },
};
