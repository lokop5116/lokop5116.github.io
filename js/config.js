'use strict';
/* ==================================================================
   SITE CONFIG — EDIT ME: this is the ONE file that holds everything the site displays.
   (Colours are the CSS variables at the top of css/base.css; animation tuning constants are at the top of each effect's file.)
   Layout of this file:  name / title / nav / hint / about / skull / cta   → the home page
                         notice                                           → the torn-paper "best on a laptop" popup shown on phones
                         projects                                         → the temporary projects page
                         terminal                                         → the terminal page (texts, `fastfetch` card, command messages)
                         contact                                          → the contact page (dial, platforms, screen-reader labels)
   {name}, {file} ... inside a text are filled in by the code (they are explained next to each text).
   If you delete a block by mistake the site falls back to plain defaults and says so in the browser console (see applyConfigDefaults in js/utils.js).
   ================================================================== */
const SITE = {
  name: 'Lakshya Sharma',                         // drawn as sand in the hero (two or more words stack on two lines on narrow screens)
  title: 'lakshya-sharma.dev',                        // browser tab title
  description: 'Small site telling you a bit more about myself',     // text shown by search engines
  url: 'https://lakshya-sharma.is-a.dev/',                                    // where the site will live, e.g. 'https://your-name.github.io/your-repo/' (with the final slash). Only used by `node tools/sync-meta.js`, which puts it into the link-preview tags; link previews (WhatsApp, Slack, LinkedIn...) need absolute addresses

  nav: {
    brand: 'Home',                        // top-left text
    brandHref: '#',
    links: [                                  // top-right links; add / remove / reorder freely
      { label: 'Resume',   href: 'resume.pdf' },
      { label: 'Contact',  href: 'contact.html' },
      { label: 'Terminal', href: 'terminal.html' }
    ]
  },

  intro: true,                                // the sand pours in from both sides and forms the name when the home page opens (false = the name is simply there)
  hint: 'Move through the noise · Scroll',     // small line at the bottom of the hero

  about: {
    label: 'About me',
    photo: "assets/profile_pic.jpeg",                              // your picture: a path such as 'assets/me.jpg' or a full URL. null = placeholder silhouette
    photoAlt: 'Something went wrong?',
    paragraphs: [                             // one string per paragraph
      'I’m Lakshya, a young developer who likes building things. I have a strong interest in systems programming, operating systems, compilers and low level development in general. My most preferred language would be C or Ziglang but I am comfortable with most popular languages.'
    ],
    status: 'Available for new projects',     // small line under the text
    birthdate: '2006-11-05'                   // YYYY-MM-DD: only the terminal's fastfetch card uses it, to work out the age (delete the line to leave the age out)
  },

  skull: {
    href: 'projects.html',                    // where clicking the skull goes
    label: 'Enter'                            // accessible name of that link
  },
  cta: {                                      // button + hint under the skull (the button goes to skull.href above)
    label: 'Click to see what’s in my head',
    hint: 'Drag to rotate · Hover to scan'
  },

  notice: {                                   // the torn-paper popup on every page, shown only on phone-sized screens (the media query is at the end of css/base.css)
    heading: 'For the best experience open this site on a laptop',   // big marker headline
    message: 'This site was made with a big screen in mind, some features may not work on a phone or behave weirdly. Highly recommended to switch your device to one with a bigger screen.',   // underneath it
    dismiss: 'Got it'                         // its button; once pressed the popup stays away for the rest of the visit. Set heading and message to '' to switch the popup off
  },

  projects: {                                 // the temporary projects page (projects.html); its GitHub button comes from the GitHub platform in `contact` below
    title: 'Projects',                        // the tab reads "Projects · <title above>"
    heading: 'Under construction',            // big marker headline
    note: 'The projects are still being put together. Until they are here, the code lives on GitHub.',
    description: 'Projects by {name}'         // search / social preview text ({name} = SITE.name)
  },

  terminal: {                                 // terminal.html (its email and GitHub details come from `contact` below, the age from about.birthdate)
    title: 'Terminal',                        // the tab reads "Terminal · <title above>"
    description: 'The terminal of {name}',    // search / social preview text ({name} = SITE.name)
    username: 'guest', hostname: 'mysite',    // the prompt: guest@mysite:~$
    tagline: 'a young developer',             // `whoami` prints "<name>, <tagline>"
    about: 'blah blah fill in later',          // what `about` prints
    intro: 'type \'help\' if you\'re confused! Or \'exit\' to go back to home',   // last line of the greeting
    skipLabel: 'Leave the terminal and go to the home page',                       // keyboard / screen-reader link at the very top of the page
    srHelp: 'This page is an interactive terminal. Type help to list the commands, and exit to go back to the home page.',   // read out by screen readers
    fetch: [                                  // the `fastfetch` card: boxes of [label, value] rows. {age} in a value becomes the age worked out from about.birthdate
      { title: 'Hardware', rows: [['OS', 'CachyOS [Arch derivative]'], ['Hobbies', 'Ricing, Chess, Games, Books']] },
      { title: 'Software', rows: [['Shell', 'Bash'], ['IDE', 'Neovim'], ['Favourite Language', 'C, Zig']] },
      { title: 'Age',      rows: [['Age', '{age}'], ['Uptime', '4 years of coding experience']] }
    ],
    messages: {                               // what the commands say. {commands}, {file}, {name}, {email}, {username} are filled in
      help: 'Available commands: {commands}.',
      helpExit: 'In case you are confused simply type \'exit\' to go back to the home page.',
      exiting: 'Exiting',
      catUsage: 'usage: cat <file>',
      catMissing: 'cat: {file}: file does not exist',
      noGithub: 'no GitHub link configured',
      noContact: 'no contact details configured',
      mail: 'mail me at- {email}',
      github: 'github username- {username}',
      notFound: 'bash: {name}: command not found. Use \'help\' for available commands.'
    }
  },

  /* ---------- the contact page (contact.html) ----------
     Each entry in `platforms` becomes one hole in the rotary dial, with its logo on it, in this order (the first one is the first hole
     after the finger stop). The dial has `holes` holes in all, like a real one; the holes without a platform stay empty.
     All handles and links below are placeholders: replace them with your own. */
  contact: {
    title: 'Contact',                                       // the tab reads "Contact · <SITE.title>"
    description: 'Ways to get in touch with {name}',        // search / social preview text ({name} = SITE.name)
    prompt: 'Pick a hole.\nDrag it up to the stop.',         // shown on the right until a platform has been dialled (\n = new line)
    hint: 'Drag a hole up to the stop · or just tap it',     // small caption under it
    sound: true,                                             // dial sounds (visitors can switch them off; their choice is remembered)
    labels: {                                                // texts for screen readers and the sound button
      dial: 'Rotary dial: turn a hole that has a logo up to the stop to see that platform',
      hole: '{name}: turn the dial to show details',          // {name} = the platform's name
      soundOn: 'Sound on',
      soundOff: 'Sound off',
      open: 'Open {name}'                                    // a platform's button text when it has no `cta` of its own
    },
    holes: 10,                                               // how many holes the dial has: a real rotary dial has 10. Platforms fill the first holes, the rest stay empty

    platforms: [
      // name: the heading · icon: the logo drawn on the hole (a name from js/contact-icons.js) · label: small line above the heading
      // handle: what you are called there · note: a sentence or two · href: where the button goes · cta: the button text
      { name: 'Email',      icon: 'email',      label: 'Write to me',   handle: 'lakshya6115@gmail.com',
        note: 'The best place for project enquiries and anything that needs more than a short message.',
        href: 'mailto:lakshya6115@gmail.com', cta: 'Send an email' },

      { name: 'GitHub',     icon: 'github',     label: 'Code',          handle: 'github.com/lokop5116',
        note: 'Open-source work, experiments and the code behind this site.',
        href: 'https://github.com/lokop5116', cta: 'Open GitHub' },

      { name: 'LinkedIn',   icon: 'linkedin',   label: 'Professional',  handle: 'Lakshya Sharma',
        note: 'Work history, and the easiest way to connect professionally.',
        href: 'https://www.linkedin.com/in/lakshya-sharma-4a7498312', cta: 'Open LinkedIn' },

      { name: 'Instagram',  icon: 'instagram',  label: 'Pictures',      handle: '@lakshya_5116',
        note: 'Photos and whatever is going on away from the screen.',
        href: 'https://www.instagram.com/lakshya_5116', cta: 'Open Instagram' }
    ]
  }
};
