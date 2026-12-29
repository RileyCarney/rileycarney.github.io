/* ==========================================================================
   apps/system/mascot/sprites.js
   Pixel-art sprite sheets for "Ri" — a fixed-colour purple hexagon head on
   a tuxedo body with a bowtie. Every frame is a 24x32 palette-indexed grid.
   No external image assets (CSP-safe).
   ========================================================================== */
(function (root) {
  'use strict';

  var WIDTH = 24;
  var HEIGHT = 32;

  /* Fixed palette — intentionally does NOT track theme CSS variables.
     Outline & shade keep the purple hexagon head readable on purple themes. */
  var PALETTE = Object.freeze({
    '.': null,         // transparent
    'o': '#2a1745',    // hexagon outline (deep purple-black)
    'p': '#6b3fa0',    // hexagon main purple (fixed)
    'd': '#4f2d7a',    // hexagon shade
    'h': '#8a5cc4',    // hexagon highlight
    'k': '#15151c',    // tuxedo / pants / shoes / pupils
    'g': '#343444',    // tuxedo lapel highlight
    'w': '#f4f4f8',    // dress shirt / gloves / eye sclera
    'r': '#c0392b',    // bowtie red
    'b': '#922b21'     // bowtie shade
  });

  var ROCK_PALETTE = Object.freeze(['#4f4b5c', '#6c667a', '#353240']);

  /* Helper to compose a full 24x32 frame from a head (rows 0..12) and body (rows 13..31). */
  function buildFrame(head, body) {
    return head.concat(body);
  }

  /* Singing mouth frames on the filled flat-top purple hexagon head */
  var HEAD_SING_OPEN = [
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohppppppppppppdo....',
    '...ohpppwwppppwwpppdo...',
    '...oppppwkppppwkpppdo...',
    '...oppppppoooopppppdo...',
    '....odpppokkkkopppdo....',
    '.....odpppoooopppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '..........oooo..........'
  ];

  var HEAD_SING_MID = [
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohppppppppppppdo....',
    '...ohpppwwppppwwpppdo...',
    '...oppppwkppppwkpppdo...',
    '...oppppppoooopppppdo...',
    '....odpppoowwoopppdo....',
    '.....odppppppppppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '..........oooo..........'
  ];

  var HEAD_SING_CLOSED = [
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohppppppppppppdo....',
    '...ohpppwwppppwwpppdo...',
    '...oppppwkppppwkpppdo...',
    '...opppppppppppppppdo...',
    '....odppppooooppppdo....',
    '.....odppppppppppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '..........oooo..........'
  ];

  /* Steady arm extended forward holding the microphone */
  var BODY_HOLD_MIC = [
    '.......kkgwwggkk........',
    '......kkgwrbwggkk.......',
    '......kkgrrbrggkk.......',
    '.....kkkggwwwggkkk......',
    '.....kkkkgwwwgkkkkwww...',
    '.....kkkkkgwgkkkkkkww...',
    '.....kkk.kkgkk..........',
    '.....kkk.kkkkk..........',
    '.....www.kkkkk..........',
    '.....ww..kkkkk..........',
    '.........kkkkk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '........kkk.kkk.........',
    '.......kkkk.kkkk........',
    '........................'
  ];

  /* Solidly filled flat-top hexagon heads (13 rows x 24 cols). */
  var HEAD_NEUTRAL = [
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohppppppppppppdo....',
    '...ohppwwppppppwwppdo...',
    '...opppwkppppppkwppdo...',
    '...opppppppppppppppdo...',
    '....odppppppppppppdo....',
    '.....odppppppppppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '..........oooo..........'
  ];

  var HEAD_BLINK = [
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohppppppppppppdo....',
    '...ohppppppppppppppdo...',
    '...opppkkppppppkkppdo...',
    '...opppppppppppppppdo...',
    '....odppppppppppppdo....',
    '.....odppppppppppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '..........oooo..........'
  ];

  var HEAD_LOOK_L = [
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohppppppppppppdo....',
    '...ohpwwppppppwwpppdo...',
    '...oppkwppppppkwpppdo...',
    '...opppppppppppppppdo...',
    '....odppppppppppppdo....',
    '.....odppppppppppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '..........oooo..........'
  ];

  var HEAD_LOOK_R = [
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohppppppppppppdo....',
    '...ohpppwwppppppwwpdo...',
    '...oppppwkppppppwkddo...',
    '...opppppppppppppppdo...',
    '....odppppppppppppdo....',
    '.....odppppppppppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '..........oooo..........'
  ];

  var HEAD_LOOK_U = [
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohpppkkppppkkddo....',
    '...ohppppwwppppwwppdo...',
    '...opppppppppppppppdo...',
    '...opppppppppppppppdo...',
    '....odppppppppppppdo....',
    '.....odppppppppppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '..........oooo..........'
  ];

  var HEAD_LOOK_D = [
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohppppppppppppdo....',
    '...ohppppppppppppppdo...',
    '...opppwwppppppwwppdo...',
    '...opppwkppppppkwppdo...',
    '....odppppppppppppdo....',
    '.....odppppppppppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '..........oooo..........'
  ];

  var HEAD_HAPPY = [
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohppppppppppppdo....',
    '...ohppkkppppppkkppdo...',
    '...oppkppkppppkppkpdo...',
    '...opppppppppppppppdo...',
    '....odppwwwwwwwwppdo....',
    '.....odppppppppppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '..........oooo..........'
  ];

  var HEAD_YAWN = [
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohppppppppppppdo....',
    '...ohppkkppppppkkppdo...',
    '...opppppppppppppppdo...',
    '...oppppppoooopppppdo...',
    '....odpppookkoppppdo....',
    '.....odpppoooopppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '..........oooo..........'
  ];

  var HEAD_COVER_EYES = [
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohppppppppppppdo....',
    '...oowwwopppppowwwpdo...',
    '...oowwwopppppowwwpdo...',
    '...opppppppppppppppdo...',
    '....odppppppppppppdo....',
    '.....odppppppppppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '..........oooo..........'
  ];

  var HEAD_SURPRISED = [
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohppwwppppwwppdo....',
    '...ohpppwkppppkwpppdo...',
    '...oppppwwppppwwpppdo...',
    '...oppppppokkopppppdo...',
    '....odppppokkoppppdo....',
    '.....odppppppppppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '..........oooo..........'
  ];

  /* Tuxedo bodies with red bowtie (19 rows x 24 cols). */
  var BODY_IDLE = [
    '.......kkgwwggkk........',
    '......kkgwrbwggkk.......',
    '......kkgrrbrggkk.......',
    '.....kkkggwwwggkkk......',
    '.....kkkkgwwwgkkkk......',
    '.....kkkkkgwgkkkkk......',
    '.....kkk.kkgkk.kkk......',
    '.....kkk.kkkkk.kkk......',
    '.....www.kkkkk.www......',
    '.....ww..kkkkk..ww......',
    '.........kkkkk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '........kkk.kkk.........',
    '.......kkkk.kkkk........',
    '........................'
  ];

  var BODY_WAVE_1 = [
    '.......kkgwwggkk...ww...',
    '......kkgwrbwggkk.www...',
    '......kkgrrbrggkk.kk....',
    '.....kkkggwwwggkkkk.....',
    '.....kkkkgwwwgkkkk......',
    '.....kkkkkgwgkkkkk......',
    '.....kkk.kkgkk..........',
    '.....kkk.kkkkk..........',
    '.....www.kkkkk..........',
    '.....ww..kkkkk..........',
    '.........kkkkk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '........kkk.kkk.........',
    '.......kkkk.kkkk........',
    '........................'
  ];

  var BODY_WAVE_2 = [
    '.......kkgwwggkk..ww....',
    '......kkgwrbwggkk..www..',
    '......kkgrrbrggkk.kkk...',
    '.....kkkggwwwggkkkk.....',
    '.....kkkkgwwwgkkkk......',
    '.....kkkkkgwgkkkkk......',
    '.....kkk.kkgkk..........',
    '.....kkk.kkkkk..........',
    '.....www.kkkkk..........',
    '.....ww..kkkkk..........',
    '.........kkkkk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '........kkk.kkk.........',
    '.......kkkk.kkkk........',
    '........................'
  ];

  var BODY_BOWTIE = [
    '.......kkgwwggkk........',
    '......kkgwrbwggkk.......',
    '......kkgrrbrggkk.......',
    '.....kkkggwwwggkkk......',
    '.....kkkkgwwwgkkkk......',
    '.....kkkkkgwgkkkkk......',
    '.....kkk.kkgkk.kkk......',
    '.....kkk.kkkkk.kkk......',
    '.....ww..kkkkk..ww......',
    '.........kkkkk..........',
    '.........kkkkk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '........kkk.kkk.........',
    '.......kkkk.kkkk........',
    '........................'
  ];

  var BODY_COVER = [
    '.....wwkkgwwggkkww......',
    '.....wwkgwrbwggkww......',
    '......kkgrrbrggkk.......',
    '......kkggwwwggkk.......',
    '......kkkgwwwgkkk.......',
    '.......kkkgggkkk........',
    '.........kkgkk..........',
    '.........kkkkk..........',
    '.........kkkkk..........',
    '.........kkkkk..........',
    '.........kkkkk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '........kkk.kkk.........',
    '.......kkkk.kkkk........',
    '........................'
  ];

  var BODY_CLAP = [
    '.......kkgwwggkk........',
    '......kkgwrbwggkk.......',
    '......kkgrrbrggkk.......',
    '.....kkkggwwwggkkk......',
    '.....kkkkwwwwwkkkk......',
    '......kkkwwwwwkkk.......',
    '.........kkgkk..........',
    '.........kkkkk..........',
    '.........kkkkk..........',
    '.........kkkkk..........',
    '.........kkkkk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '........kkk.kkk.........',
    '.......kkkk.kkkk........',
    '........................'
  ];

  var BODY_POINT = [
    '.......kkgwwggkk........',
    '......kkgwrbwggkk.......',
    '......kkgrrbrggkk.......',
    '.....kkkggwwwggkkkkkwww.',
    '.....kkkkgwwwgkkkkkkkkw.',
    '.....kkkkkgwgkkkkk......',
    '.....kkk.kkgkk..........',
    '.....kkk.kkkkk..........',
    '.....www.kkkkk..........',
    '.....ww..kkkkk..........',
    '.........kkkkk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '........kkk.kkk.........',
    '.......kkkk.kkkk........',
    '........................'
  ];

  var BODY_WALK_A = [
    '.......kkgwwggkk........',
    '......kkgwrbwggkk.......',
    '......kkgrrbrggkk.......',
    '.....kkkggwwwggkkk......',
    '....kkkkkgwwwgkkkkk.....',
    '....kkkkkgwgkkkkkkk.....',
    '....ww..kkgkk....ww.....',
    '........kkkkk...........',
    '........kkkkk...........',
    '........kkkkk...........',
    '.......kkk.kkk..........',
    '......kkk...kkk.........',
    '......kk.....kk.........',
    '.....kkk.....kkk........',
    '.....kk.......kk........',
    '....kkk.......kk........',
    '....kkk......kkk........',
    '...kkkk......kkkk.......',
    '........................'
  ];

  var BODY_WALK_B = [
    '.......kkgwwggkk........',
    '......kkgwrbwggkk.......',
    '......kkgrrbrggkk.......',
    '.....kkkggwwwggkkk......',
    '....kkkkkgwwwgkkkkk.....',
    '....kkkkkgwgkkkkkkk.....',
    '....ww..kkgkk....ww.....',
    '........kkkkk...........',
    '........kkkkk...........',
    '........kkkkk...........',
    '........kk.kk...........',
    '........kk.kk...........',
    '.......kk...kk..........',
    '.......kk...kk..........',
    '........kk.kk...........',
    '........kk.kk...........',
    '.......kkk.kkk..........',
    '.......kkkk.kkk.........',
    '........................'
  ];

  /* Back-of-head solid flat-top hexagon (facing the wall) */
  var HEAD_BACK = [
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohdddddddddddo.....',
    '....ohdddddddddddddo....',
    '...ohdddddddddddddddo...',
    '...odddddppppdddddddo...',
    '...oddddppppppddddddo...',
    '....oddddddddddddddo....',
    '.....oddddddddddddo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '..........oooo..........'
  ];

  /* 3/4 turned head peeking toward next hold */
  var HEAD_3Q = [
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohddddddddppppdo....',
    '...ohdddddddddppwwpdo...',
    '...odddddddddddpwkppo...',
    '...odddddddddddppppdo...',
    '....odddddddddppppdo....',
    '.....odddddddppppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '..........oooo..........'
  ];

  /* Back-view tuxedo climbing bodies (facing the wall, reaching & flagging) */
  var BODY_CLIMB_BACK_A = [
    '..ww...kkkkkkkkkk.......',
    '.www..kkkkkkkkkkkk......',
    '..kk.kkkggggggggkkk.....',
    '...kkkkkkkkkkkkkkkkk....',
    '....kkkkkkkkkkkkkkkkww..',
    '.....kkkkkkkkkkkkkkwww..',
    '......kkkkkkkkkkkk......',
    '.......kkkkkkkkkk.......',
    '.......kkk....kkk.......',
    '......kkk......kkk......',
    '......kk........kk......',
    '.....kkk........kkk.....',
    '.....kk..........kk.....',
    '....kkk..........kkk....',
    '....kk...........kk.....',
    '...kkk..........kkk.....',
    '...kkk..........kkk.....',
    '..kkkk.........kkkk.....',
    '........................'
  ];

  var BODY_CLIMB_BACK_B = [
    '.......kkkkkkkkkk...ww..',
    '......kkkkkkkkkkkk.www..',
    '.....kkkggggggggkkk.kk..',
    '....kkkkkkkkkkkkkkkkk...',
    '..wwkkkkkkkkkkkkkkkk....',
    '..wwwkkkkkkkkkkkkkk.....',
    '......kkkkkkkkkkkk......',
    '.......kkkkkkkkkk.......',
    '.......kkk....kkk.......',
    '......kkk......kkk......',
    '......kk........kk......',
    '.....kkk........kkk.....',
    '.....kk..........kk.....',
    '....kkk..........kkk....',
    '.....kk...........kk....',
    '.....kkk..........kkk...',
    '.....kkk..........kkk...',
    '....kkkk.........kkkk...',
    '........................'
  ];

  var BODY_CLIMB_SWING = [
    '..ww...kkkkkkkkkk...ww..',
    '.www..kkkkkkkkkkkk.www..',
    '..kk.kkkggggggggkkk.kk..',
    '...kkkkkkkkkkkkkkkkk....',
    '....kkkkkkkkkkkkkkk.....',
    '.....kkkkkkkkkkkkk......',
    '......kkkkkkkkkkk.......',
    '.......kkkkkkkkk........',
    '......kkk....kkk........',
    '.....kkk......kkk.......',
    '....kkk........kkk......',
    '...kkk..........kkk.....',
    '..kkk............kkk....',
    '..kk..............kk....',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................'
  ];

  var BODY_CLIMB_A = [
    '...ww..kkgwwggkk........',
    '..www.kkgwrbwggkk.......',
    '...kk.kkgrrbrggkk.......',
    '....kkkkggwwwggkkk......',
    '.....kkkkgwwwgkkkkk.....',
    '......kkkkgwgkkkkkww....',
    '.........kkgkk...www....',
    '.........kkkkk..........',
    '.........kkkkk..........',
    '........kkk.kkk.........',
    '.......kkk...kkk........',
    '.......kk.....kk........',
    '......kkk.....kk........',
    '......kk......kkk.......',
    '.....kkk.......kk.......',
    '.....kk........kk.......',
    '....kkk.......kkk.......',
    '....kkk......kkkk.......',
    '........................'
  ];

  var BODY_CLIMB_B = [
    '.......kkgwwggkk...ww...',
    '......kkgwrbwggkk.www...',
    '......kkgrrbrggkk.kk....',
    '.....kkkggwwwggkkkk.....',
    '....kkkkkgwwwgkkkk......',
    '...wwkkkkkgwgkkkk.......',
    '...www...kkgkk..........',
    '.........kkkkk..........',
    '.........kkkkk..........',
    '........kkk.kkk.........',
    '.......kkk...kkk........',
    '.......kk.....kk........',
    '.......kk.....kkk.......',
    '......kkk......kk.......',
    '......kk.......kkk......',
    '......kk........kk......',
    '.....kkk.......kkk......',
    '....kkkk.......kkk......',
    '........................'
  ];

  var BODY_HANG = [
    '...ww..kkgwwggkk........',
    '..www.kkgwrbwggkk.......',
    '...kk.kkgrrbrggkk.......',
    '....kkkkggwwwggkkk......',
    '.....kkkkgwwwgkkkk......',
    '......kkkkgwgkkkkk......',
    '.........kkgkk..kk......',
    '.........kkkkk..www.....',
    '.........kkkkk...ww.....',
    '.........kkkkk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk..kk.........',
    '.........kk..kk.........',
    '........kkk..kkk........',
    '.......kkkk..kkk........',
    '........................'
  ];

  var BODY_VICTORY = [
    '..ww...kkgwwggkk...ww...',
    '.www..kkgwrbwggkk..www..',
    '..kk..kkgrrbrggkk..kk...',
    '...kkkkkggwwwggkkkkk....',
    '.....kkkkgwwwgkkkk......',
    '......kkkkgwgkkkk.......',
    '.........kkgkk..........',
    '.........kkkkk..........',
    '.........kkkkk..........',
    '........kkk.kkk.........',
    '.......kkk...kkk........',
    '.......kk.....kk........',
    '.......kk.....kk........',
    '.......kk.....kk........',
    '......kkk.....kkk.......',
    '......kk.......kk.......',
    '.....kkk.......kkk......',
    '....kkkk.......kkkk.....',
    '........................'
  ];

  var BODY_SLIP = [
    '.......kkgwwggkk...ww...',
    '..ww..kkgwrbwggkk.www...',
    '.www..kkgrrbrggkk.kk....',
    '..kkkkkkggwwwggkkkk.....',
    '.....kkkkgwwwgkkkk......',
    '......kkkkgwgkkkk.......',
    '.........kkgkk..........',
    '.........kkkkk..........',
    '........kkkkkkk.........',
    '.......kkk...kkk........',
    '......kkk.....kkk.......',
    '......kk.......kk.......',
    '.....kk.........kk......',
    '.....kk.........kk......',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................'
  ];

  var BODY_WINDOW_PERCH = [
    '.......kkgwwggkk........',
    '......kkgwrbwggkk.......',
    '....kkkkgrrbrggkkkk.....',
    '...kkkkkggwwwggkkkkk....',
    '...kkk.kkgwwwgkk.kkk....',
    '...kkk.kkkgwgkkk.kkk....',
    '...kkk...kkkkk...kkk....',
    '...www...kkkkk...www....',
    '...www...kkkkk...www....',
    '...ww.............ww....',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................'
  ];

  var BODY_WINDOW_JUMP = [
    '.ww....kkgwwggkk....ww..',
    'www...kkgwrbwggkk..www..',
    '.kkk..kkgrrbrggkk.kkk...',
    '..kkkkkkggwwwggkkkkk....',
    '....kkkkkgwwwgkkkk......',
    '......kkkkgwgkkkk.......',
    '.........kkgkk..........',
    '........kkkkkkk.........',
    '.......kkk...kkk........',
    '......kkk.....kkk.......',
    '.....kkk.......kkk......',
    '....kkk.........kkk.....',
    '....kkkk.......kkkk.....',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................'
  ];

  var HEAD_EMPTY = new Array(13).fill('........................');
  var BODY_EMPTY = new Array(19).fill('........................');

  /* Peek frame: top half of Ri peeking from bottom edge. */
  var PEEK_FRAME = HEAD_EMPTY.concat([
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohppppppppppppdo....',
    '...ohppwwppppppwwppdo...',
    '...opppwkppppppkwppdo...',
    '...opppppppppppppppdo...',
    '....odppppppppppppdo....',
    '.....odppppppppppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '....ww...kkgwwggkk..ww..',
    '...www..kkgwrbwggkk.www.',
    '....kk..kkgrrbrggkk.kk..',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................'
  ]);

  /* Bow frame: head dipped lower over torso. */
  var BOW_FRAME = [
    '........................',
    '........................',
    '........................',
    '........................',
    '.......oooooooooo.......',
    '......ohhhhhhhhhho......',
    '.....ohppppppppppdo.....',
    '....ohppppppppppppdo....',
    '...ohppkkppppppkkppdo...',
    '...opppppppppppppppdo...',
    '....odppppppppppppdo....',
    '.....odppppppppppdo.....',
    '......oddddddddddo......',
    '.......oooooooooo.......',
    '.......kkgwwggkk........',
    '......kkgwrbwggkk.......',
    '......kkgrrbrggkk.......',
    '.....kkkggwwwggkkk......',
    '.....kkkkgwwwgkkkk......',
    '.....kkkkkgwgkkkkk......',
    '.....kkk.kkgkk.kkk......',
    '.....www.kkkkk.www......',
    '.........kkkkk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '.........kk.kk..........',
    '........kkk.kkk.........',
    '.......kkkk.kkkk........',
    '........................'
  ];

  var ANIMATIONS = Object.freeze({
    idle: [buildFrame(HEAD_NEUTRAL, BODY_IDLE), buildFrame(HEAD_BLINK, BODY_IDLE)],
    wave: [buildFrame(HEAD_HAPPY, BODY_WAVE_1), buildFrame(HEAD_HAPPY, BODY_WAVE_2), buildFrame(HEAD_NEUTRAL, BODY_WAVE_1)],
    bow: [buildFrame(HEAD_NEUTRAL, BODY_IDLE), BOW_FRAME, BOW_FRAME],
    adjustBowtie: [buildFrame(HEAD_NEUTRAL, BODY_IDLE), buildFrame(HEAD_NEUTRAL, BODY_BOWTIE), buildFrame(HEAD_HAPPY, BODY_IDLE)],
    lookL: [buildFrame(HEAD_LOOK_L, BODY_IDLE)],
    lookR: [buildFrame(HEAD_LOOK_R, BODY_IDLE)],
    lookU: [buildFrame(HEAD_LOOK_U, BODY_IDLE)],
    lookD: [buildFrame(HEAD_LOOK_D, BODY_IDLE)],
    shake: [buildFrame(HEAD_LOOK_L, BODY_IDLE), buildFrame(HEAD_LOOK_R, BODY_IDLE)],
    nod: [buildFrame(HEAD_HAPPY, BODY_IDLE), buildFrame(HEAD_LOOK_D, BODY_IDLE)],
    coverEyes: [buildFrame(HEAD_COVER_EYES, BODY_COVER)],
    clap: [buildFrame(HEAD_HAPPY, BODY_IDLE), buildFrame(HEAD_HAPPY, BODY_CLAP)],
    yawn: [buildFrame(HEAD_YAWN, BODY_IDLE)],
    climbA: [buildFrame(HEAD_LOOK_U, BODY_CLIMB_A)],
    climbB: [buildFrame(HEAD_LOOK_U, BODY_CLIMB_B)],
    climbBackA: [buildFrame(HEAD_BACK, BODY_CLIMB_BACK_A)],
    climbBackB: [buildFrame(HEAD_BACK, BODY_CLIMB_BACK_B)],
    climbReach3Q: [buildFrame(HEAD_3Q, BODY_CLIMB_BACK_A)],
    climbSwing: [buildFrame(HEAD_BACK, BODY_CLIMB_SWING)],
    hang: [buildFrame(HEAD_NEUTRAL, BODY_HANG)],
    reach: [buildFrame(HEAD_LOOK_U, BODY_CLIMB_A)],
    slip: [buildFrame(HEAD_SURPRISED, BODY_SLIP), buildFrame(HEAD_SURPRISED, BODY_HANG)],
    waveFromWall: [buildFrame(HEAD_HAPPY, BODY_WAVE_1), buildFrame(HEAD_HAPPY, BODY_WAVE_2)],
    victory: [buildFrame(HEAD_HAPPY, BODY_VICTORY)],
    peek: [PEEK_FRAME],
    point: [buildFrame(HEAD_LOOK_R, BODY_POINT)],
    walk: [buildFrame(HEAD_NEUTRAL, BODY_WALK_A), buildFrame(HEAD_NEUTRAL, BODY_WALK_B)],
    windowPerch: [buildFrame(HEAD_NEUTRAL, BODY_WINDOW_PERCH), buildFrame(HEAD_BLINK, BODY_WINDOW_PERCH)],
    windowJump: [buildFrame(HEAD_HAPPY, BODY_WINDOW_JUMP)],
    sing: [
      buildFrame(HEAD_SING_OPEN, BODY_HOLD_MIC),
      buildFrame(HEAD_SING_MID, BODY_HOLD_MIC),
      buildFrame(HEAD_SING_CLOSED, BODY_HOLD_MIC),
      buildFrame(HEAD_SING_MID, BODY_HOLD_MIC)
    ]
  });

  /* Unused BODY_EMPTY kept out of export; silence linter reference */
  void BODY_EMPTY;

  var RiSprites = Object.freeze({
    WIDTH: WIDTH,
    HEIGHT: HEIGHT,
    PALETTE: PALETTE,
    ROCK_PALETTE: ROCK_PALETTE,
    ANIMATIONS: ANIMATIONS
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiSprites;
  }
  if (root) {
    root.RCRiSprites = RiSprites;
  }
})(typeof window !== 'undefined' ? window : globalThis);
