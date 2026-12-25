// Everything that can be drawn. One entry per word: the name on the card, then other answers that count, divided by "|".
// Case, plurals, spaces and hyphens do not need their own spelling here, see guess.js.
// Silly combinations are SUBJECTS x SITUATIONS, and every pair has to read well. In a situation the part to find is in [brackets].

const split = (text) => text.split(/[;\n]/).map((s) => s.trim()).filter(Boolean);
const entry = (text) => { const all = text.split('|').map((s) => s.trim()); return { name: all[0], all }; };

export const EASY = split(`
  cat|kitty|kitten; dog|puppy|doggy; fish; bird; horse|pony; cow; pig|piggy; sheep|lamb; duck|duckling; chicken|hen; rabbit|bunny|hare; mouse|rat
  elephant; giraffe; lion; tiger; bear; monkey|ape|chimp|chimpanzee; snake; frog|toad; turtle|tortoise; snail; spider; butterfly; bee|bumblebee|honeybee
  ladybug|ladybird|lady bird; ant; caterpillar; worm|earthworm; owl; penguin; whale; shark; dolphin; octopus|squid; crab; starfish|sea star; jellyfish
  crocodile|alligator|croc; dinosaur|dino|t rex; zebra; kangaroo; hedgehog; squirrel; fox; wolf; deer|stag; swan; flamingo; peacock; parrot; bat; seahorse
  camel; goat; donkey|mule; koala; panda; hippo|hippopotamus; rhino|rhinoceros; unicorn; dragon
  apple; banana; orange; lemon; strawberry; cherry; grapes|bunch of grapes; pear; pineapple; watermelon|melon; carrot; potato; tomato; onion; mushroom|toadstool
  corn|sweetcorn|corn on the cob|maize; broccoli; pumpkin|jack o lantern; fried egg|egg; bread|loaf|loaf of bread; cheese; pizza|slice of pizza
  hamburger|burger|cheeseburger; hot dog; fries|french fries|chips; sandwich; ice cream|ice cream cone; cake|birthday cake|slice of cake; cupcake|muffin
  cookie|biscuit; donut|doughnut; lollipop|lolly; candy|sweets|sweetie; chocolate|chocolate bar|bar of chocolate; popcorn; pancakes; honey|honey pot|jar of honey
  milk|carton of milk|bottle of milk; coffee|cup of coffee; sausage; taco; sushi; soup|bowl of soup; avocado; pretzel; waffle; pie|apple pie
  house|home; door; window; chair; table; bed; sofa|couch|settee; lamp; clock; key; lock|padlock; book; pencil; pen; scissors; ruler; paintbrush|brush
  cup|mug; plate|dish; fork; spoon; knife; bottle; glasses|spectacles|eyeglasses|specs; frying pan|pan; teapot; kettle; toaster; fridge|refrigerator
  oven|stove|cooker; washing machine|washer; bathtub|bath|tub; toilet|loo; shower; toothbrush; comb; mirror; towel; soap|bar of soap; pillow|cushion; blanket
  ladder; stairs|staircase|steps; fireplace; candle; light bulb|bulb; umbrella; basket; bucket|pail; broom|broomstick; box|cardboard box; present|gift
  balloon; kite; ball|beach ball; teddy bear|teddy; doll; robot; puzzle|jigsaw|jigsaw puzzle; dice|die; crayon|wax crayon; backpack|rucksack|schoolbag|school bag
  suitcase|luggage; wallet|purse; camera; phone|telephone|mobile phone|cell phone|smartphone|mobile; computer|laptop|pc; television|tv|telly; radio
  headphones|earphones; microphone|mic; guitar; piano; drum|drum kit; trumpet; violin|fiddle; bell; flag; map; envelope|letter|mail; newspaper; calendar
  magnet; battery; glue; hammer; saw|handsaw; screwdriver; nail; axe|ax|hatchet; shovel|spade; rope; chain; anchor; magnifying glass|magnifier; trophy; medal
  crown; ring|diamond ring|engagement ring; necklace; diamond|gem|jewel; coin; money|cash|banknote; treasure chest|treasure; sword; shield; bow and arrow|archery
  hat|top hat; shirt|t shirt|tee shirt; trousers|pants|jeans; dress; skirt; sock; shoe|sneaker|trainers; boot|wellies|rain boots; glove|mitten; scarf
  coat|jacket; tie|necktie; bow tie; belt; button; zipper|zip; sunglasses|shades; bikini|swimsuit|swimming costume; sandals|flip flops; slippers; watch|wristwatch
  eye; nose; ear; mouth|lips; hand; foot; tooth; hair; beard; moustache|mustache; heart|love; skeleton|skull; bone; brain; finger; tongue; baby
  sun; moon|crescent moon; star; cloud; rain|raindrops|rainy; snowflake; snowman; rainbow; lightning|thunder|thunderbolt|lightning bolt|thunderstorm
  tornado|twister|whirlwind; fire|flame|campfire|bonfire; tree; flower|daisy; rose; sunflower; tulip; cactus; leaf; grass; mountain; volcano
  island|desert island; beach; wave; river|stream; waterfall; forest|woods; palm tree|palm; acorn; feather; shell|seashell; rock|stone|boulder
  planet|saturn; earth|globe|world; shooting star|falling star|comet; nest|bird nest|birds nest; spider web|web|cobweb; puddle
  car|automobile; bus; truck|lorry; train|locomotive; bicycle|bike|cycle; motorcycle|motorbike; airplane|plane|aeroplane|jet; helicopter|chopper
  rocket|spaceship|rocket ship|spacecraft|space rocket; boat|rowing boat|rowboat; sailboat|sailing boat|yacht; submarine; tractor; ambulance
  fire truck|fire engine; police car; taxi|cab; skateboard; scooter; roller skate|rollerblade; hot air balloon; wheel|tyre|tire; traffic light|stoplight
  road|street; bridge; tent; castle; lighthouse; windmill; igloo; church; barn|farm; fence; gate; mailbox|letterbox|postbox; bench; swing; slide
  seesaw|see saw|teeter totter; sandcastle; swimming pool|pool; fountain; ferris wheel|big wheel; playground
  ghost; witch; wizard|sorcerer; pirate; king; queen; princess; knight; mermaid; fairy; angel; clown; alien|martian; monster; vampire; zombie; mummy; ninja; cowboy
  astronaut|spaceman|cosmonaut; superhero; santa claus|santa|father christmas; christmas tree|xmas tree; elf
  football|soccer|soccer ball; basketball; tennis racket|tennis; baseball bat|baseball; bowling|bowling ball|bowling pins; golf|golf club
  sled|sledge|sleigh|toboggan; ice skate|ice skating; skis|ski|skiing|skier; fishing rod|fishing|fishing pole; dartboard|darts|dart; whistle; boomerang; yo yo
  arrow; circle; square; triangle; question mark; birdcage|cage; fish tank|aquarium|fishbowl|fish bowl; birdhouse; doghouse|kennel; bowl; straw
  chopsticks; jar|jam jar|jam; toolbox; ladle; picture frame|frame|painting; carpet|rug; curtains; pyjamas|pajamas; hairbrush
`).map(entry);

export const HARD = split(`
  sneeze|sneezing|achoo; sleepwalking|sleepwalk|sleepwalker; juggling|juggle|juggler; yoga; haircut|hairdresser|barber|barber shop; camping|campsite
  surfing|surf|surfer; scuba diving|diving|diver|scuba diver|snorkeling|snorkelling; parachute|skydiving|skydiver|parachuting; rock climbing|climbing|climber
  tug of war; hide and seek; leapfrog; hopscotch; karaoke|singing|singer; ballet|ballerina|ballet dancer; handstand; cartwheel; weightlifting|weightlifter|lifting weights
  marathon|running|runner|race; arm wrestling; pillow fight; snowball fight|snowball; food fight; nightmare|bad dream; whispering|whisper|secret; high five
  handshake|shaking hands|shake hands; hug|hugging|cuddle; tickling|tickle; sunbathing|sunbathe|sunbather; tightrope|tightrope walker|tightrope walking
  wedding|marriage|getting married; birthday party; picnic; barbecue|bbq|barbeque|grill; halloween|trick or treat; parade; fireworks; magic trick|magician|magic
  graduation; traffic jam; power cut|blackout|power outage; earthquake; avalanche; flood|flooding; eclipse|solar eclipse|lunar eclipse
  northern lights|aurora|aurora borealis|polar lights; sunset|sunrise|sundown; galaxy|milky way; black hole; explosion|bang|big bang|explode
  haunted house; library; museum|art gallery|gallery; hospital; airport; supermarket|grocery store; bakery|baker; cinema|movie theater|movie theatre|movies; zoo; circus
  theme park|amusement park|funfair|fairground; prison|jail; laboratory|lab; greenhouse; gas station|petrol station|filling station; bus stop; train station|railway station
  crossroads|intersection; roundabout|traffic circle; maze|labyrinth; pyramid; cave; desert; jungle|rainforest; oasis; swamp|bog; coral reef|coral; iceberg|glacier
  canyon; cliff; treehouse; skyscraper; drawbridge; dam; well|wishing well; north pole
  compass; hourglass|sand timer|egg timer; sundial; telescope; microscope; stethoscope; thermometer; injection|syringe|shot|vaccination|vaccine; crutches; wheelchair
  bandage|plaster|sticking plaster; x ray; tweezers; periscope; binoculars; metronome; accordion|squeezebox; harp; bagpipes; saxophone|sax; xylophone; harmonica|mouth organ
  record player|turntable|gramophone|vinyl; typewriter; sewing machine; knitting|knit|knitting needles; cuckoo clock; grandfather clock; chandelier; rocking chair; bunk bed
  hammock; vacuum cleaner|vacuum|vacuuming; hair dryer|hair drier|blow dryer; ironing board|iron|ironing|flat iron; coat hanger|hanger|clothes hanger
  clothesline|washing line|clothes line|laundry; mousetrap; lawn mower|mower|mowing the lawn; wheelbarrow; watering can; scarecrow; weather vane|weathercock
  garden gnome|gnome; beehive|hive; unicycle; tandem|tandem bike|tandem bicycle; monocle; wig; kilt; tuxedo|suit|dinner jacket; life jacket|life vest; jetpack
  hovercraft; cable car|gondola|ski lift; roller coaster; carousel|merry go round; bumper cars|dodgems|bumper car; cruise ship|ocean liner; shipwreck|sunken ship
  message in a bottle; pirate ship; catapult; cannon; suit of armor|armor|armour|suit of armour; magic wand|wand; crystal ball|fortune teller; flying carpet|magic carpet
  genie|genie in a bottle|magic lamp; time machine|time travel; werewolf; centaur; cyclops; phoenix; loch ness monster|nessie|sea monster
  yeti|bigfoot|abominable snowman; leprechaun; troll|ogre; gingerbread man|gingerbread; wedding cake; garlic; artichoke; asparagus; eggplant|aubergine
  chili|chilli|chili pepper|chilli pepper|hot pepper; coconut; pomegranate; fortune cookie; cotton candy|candy floss|candyfloss; milkshake|smoothie|shake; toast; omelette|omelet
  vending machine; fondue; lasagne|lasagna; spaghetti|pasta|noodles; bubble gum|chewing gum|bubblegum; sandwich board|sandwich man
  chameleon; platypus; sloth; porcupine; skunk; raccoon|racoon; beaver; otter; walrus; narwhal; swordfish; stingray|manta ray|ray; lobster|crayfish; shrimp|prawn; scorpion
  praying mantis|mantis; dragonfly; firefly|glow worm|glowworm; mosquito|gnat; grasshopper|cricket; centipede|millipede; woodpecker; pelican; ostrich|emu; vulture; toucan
  pigeon|dove; turkey; hummingbird; armadillo; anteater; gorilla; meerkat; llama|alpaca; moose|elk; buffalo|bison; cheetah|leopard|jaguar; hyena; gecko|lizard|iguana; tadpole
  pufferfish|blowfish; electric eel|eel; mammoth|woolly mammoth; pterodactyl; hamster|guinea pig; mole|molehill; badger; poodle; reindeer; clownfish; cobra|snake charmer
  firefighter|fireman; police officer|policeman|policewoman|cop|police; doctor|physician; dentist; chef|cook; farmer; teacher; painter|artist; plumber
  mailman|postman|mail carrier|postwoman; judge; waiter|waitress; photographer|paparazzi; scientist; detective|spy|private eye|private detective; sailor; lumberjack|woodcutter
  lifeguard; referee|umpire; archaeologist; beekeeper; cheerleader; conductor|orchestra conductor; opera singer|opera; mime|mime artist; burglar|thief|robber
  sumo wrestler|sumo wrestling|sumo; fencing|fencer|sword fight; boxing|boxer|boxing match; jockey|horse racing|horse race; lion tamer; acrobat|trapeze|trapeze artist
  puppet|marionette|puppeteer; ventriloquist; gravity; echo; shadow; reflection; love at first sight; toothache; headache|migraine; black eye; broken heart|heartbreak
  broken leg|broken bone; sunburn|sunburned|sunburnt; bad hair day; stage fright; peace|peace sign|peace symbol; music|musical notes; recycling|recycle|recycling bin; evolution; wifi
  password; selfie|selfie stick; emoji|smiley|smiley face; video call; computer mouse; joystick|game controller|controller|gamepad; pinball|pinball machine; chess|chessboard; dominoes
  playing cards|poker|card game|deck of cards; tic tac toe|noughts and crosses; crossword|crossword puzzle; origami|paper crane; paper plane|paper airplane|paper aeroplane
  snow globe; russian doll|nesting doll|matryoshka; piggy bank|money box; cash register|till; shopping cart|shopping trolley|trolley; price tag; barcode; elevator|lift
  escalator; revolving door; fire extinguisher; fire hydrant|hydrant; parking meter; street lamp|lamppost|street light; stop sign; zebra crossing|crosswalk|pedestrian crossing
  speed bump; satellite|space station; moon landing; solar system; ufo|flying saucer; meteor|meteorite|asteroid; footprints; fingerprint; handcuffs
  wanted poster; bank robbery|robbery|heist; hypnosis|hypnotist|hypnotise|hypnotize; quicksand; keyhole; doorbell; chimney; boxing glove; punching bag|punchbag
  treasure map; ship in a bottle; bird watching|birdwatching|birdwatcher; wind turbine; solar panel; houseplant|potted plant; bonsai|bonsai tree; four leaf clover|clover|shamrock
  wishbone; dream catcher; lava lamp; disco ball; jukebox; jack in the box; stilts|walking on stilts; pogo stick; trapdoor; escape room; lost luggage; domino effect
  campfire story|ghost story; early bird; brain freeze; cold feet; butterfly net; snail mail; couch potato; sleeping beauty; cat burglar; copycat; night owl; monkey bars
`).map(entry);

/** With their article. Synonyms of a name that is also a word above come along by themselves. */
export const SUBJECTS = split(`
  a penguin; a giraffe; an elephant; a cat; a dog; a cow; a pig; a chicken; a duck; a sheep; a horse; a monkey; a gorilla; a lion; a tiger; a bear; a panda; a koala; a kangaroo
  a crocodile; a snake; a frog; a turtle; a snail; a shark; a whale; an octopus; a crab; a hedgehog; a fox; a wolf; a rabbit; a mouse; an owl; a flamingo; a parrot; a bat; a bee
  a spider; a ladybug; a dinosaur; a dragon; a unicorn; a robot; an alien; a ghost; a witch; a wizard; a vampire; a zombie; a mummy; a skeleton; a snowman; a pirate; a knight
  a ninja; a cowboy; a king; a queen; a princess; a mermaid; an astronaut; a clown; a chef; a grandma|grandmother|granny|old lady; a superhero; a banana; a carrot; a pineapple
  a mushroom; a cactus; a teapot; a cupcake; a potato; a giant; a caveman
`).map((text) => { const [, article, rest] = /^(an?) (.+)$/.exec(text); return { article, ...entry(rest) }; });

export const SITUATIONS = split(`
  on a [trampoline]; in a [bathtub]; riding a [bicycle]; on a [skateboard]; riding a [motorcycle]; on [roller skates|rollerskates|rollerblades|skates|roller skating]
  in a [hot air balloon]; in a [rocket]; driving a [tractor]; driving a [bus]; in a [canoe|kayak]; on a [surfboard|surf board|surfing|surfer|surf]; on a [swing]; going down a [slide]
  on a [roller coaster]; on a [ferris wheel]; on a [flying carpet]; in a [shopping cart]; in a [wheelbarrow]; with an [umbrella]; with a [parachute]; with a [jetpack]
  flying a [kite]; playing the [guitar]; playing the [piano]; playing the [drums|drum kit]; playing the [violin]; playing the [trumpet]; playing [tennis|tennis racket]
  playing [basketball]; playing [chess]; playing [golf]; playing [football]; lifting [weights|barbell|weightlifting|dumbbell|dumbbells]; doing [yoga]; doing a [handstand]
  dancing [ballet]; [juggling]; [bowling]; [fishing]; eating [spaghetti]; eating [pizza]; eating an [ice cream]; eating a [watermelon]; blowing out [candles|candle|birthday candles]
  baking a [cake]; making [pancakes]; drinking [tea|cup of tea|teacup]; with a [milkshake]; in a [top hat|hat]; wearing a [crown]; wearing [sunglasses]; wearing a [scarf]
  wearing [high heels|heels|high heeled shoes]; wearing a [wig]; wearing [pyjamas]; wearing a [tutu|ballet skirt]; with a [moustache]; with a [backpack]; with a [toothbrush|brushing teeth]
  taking a [selfie]; watching [television]; reading a [newspaper]; reading a [book]; on the [phone]; at the [dentist]; at the [hairdresser|hairdressers|haircut|barber|hair salon]
  in a [traffic jam]; in an [elevator]; on the [moon]; on a desert [island]; at the [beach]; in the [rain]; in a [snowstorm|snow|blizzard|snowing]; in a [tent]; in a [hammock]
  in a [bottle]; under a [rainbow]; under a [waterfall]; up a [tree]; on a [rooftop|roof]; on [stilts]; on [skis]; on a [sled]; walking a [tightrope]; climbing a [ladder]
  climbing a [mountain]; mowing the [lawn|lawn mower|lawnmower|mower|grass]; painting a [fence]; pushing a [pram|stroller|buggy|baby carriage]; chasing a [butterfly]
  building a [sandcastle]; winning a [trophy]; with a [magic wand]; in a [phone booth|phone box|telephone box|telephone booth]; on a [throne]; on a [unicycle]; on a [pogo stick]
  in a [barrel]; at the [disco|disco ball|nightclub|dance floor]; with a [magnet]; inside a [snow globe]
`).map((text) => { const [, before, part, after] = /^([^[]*)\[([^\]]+)\](.*)$/.exec(text); return { before, after, ...entry(part) }; });

// A silly part that is also a word of its own accepts the same answers as that word.
const known = new Map([...EASY, ...HARD].map((w) => [w.name, w.all]));
for (const part of [...SUBJECTS, ...SITUATIONS]) part.all = [...new Set([...part.all, ...(known.get(part.name) ?? [])])];
// As a whole, "mowing the lawn" is another name for the lawn mower. It has to count here too, or the lawn in it would belong to that word alone.
const answers = new Set([...known.values()].flat());
for (const part of SITUATIONS) { const phrase = `${part.before}${part.name}${part.after}`; if (answers.has(phrase)) part.all.push(phrase); }

const byName = (list) => new Map(list.map((w) => [w.name, w]));
const LISTS = { easy: byName(EASY), hard: byName(HARD), subject: byName(SUBJECTS), situation: byName(SITUATIONS) };

/**
 * A card or a word being drawn is stored as { kind: 'easy' | 'hard', name } or { kind: 'silly', name: subject, extra: situation }.
 * Returns { text, parts: [{ name, all }] } or null for something that is not in the lists.
 */
export function lookup(card) {
  if (card?.kind === 'silly') {
    const who = LISTS.subject.get(card.name), what = LISTS.situation.get(card.extra);
    return who && what ? { text: `${who.article} ${who.name} ${what.before}${what.name}${what.after}`, parts: [who, what] } : null;
  }
  const word = card?.kind === 'easy' || card?.kind === 'hard' ? LISTS[card.kind].get(card.name) : null;
  return word ? { text: word.name, parts: [word] } : null;
}
