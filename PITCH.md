Help me create an async multiplayer game based on a joke story about "The Christmas Cougar"

## Story

The Christmas Cougar is the antithesis to Santa. Whereas Santa brings good kids presents and toys, the christmas cougar is what Santa sends after bad kids. If you've been bad then the christmas cougar will come down your chimney and hunt you down and maul you. It's silly, that's it.

For the game's perspective this should be async multiplayer game where one player is the cougar and up to four other players are the kids.

## Gameplay Loop

The gameplay loop is essentially hide and seek. The kids hide and sneak around the cougar and the cougar hunts after them. The goal of the kids is to get their shoes on, find the key to the building, and escape from the building. The kids would have to search for these items and sneak around while avoiding making noise (running, stomping, heavy breathing, etc) and trying to keep their movements hidden by closing doors behind them and turning off lights so that the cougar can't create a mental map of their movements (ie: door that is opened that was previously closed, light that is on or off that previously wasn't). If kids can get out of the building then they win, if the cougar mauls them all then it wins.

On round start the kids get a 60 second headstart. Round starts with the cougar screaming and waking up the screens with a short cutscene showing the cougar landing on the roof and screaming and the kids waking up and jumping out of bed.

### Cougar gameplay

- the cougar plays in third person
- the cougar can see in the dark
- the cougar can "sense" players when standing still and focusing
  - when sensing they can visualize smells, lighter noises
- the cougar can sprint, pounce, and sneak
- the cougar can visualize loud noises with a screen border indicator in the direction of the sound
- when the cougar catches a kid it should play a cinematic of the kid being comically mauled. the violence should be ridiculously exagerated and silly
  - the cougar is locked while this is happening giving the other players time to escape

### Kids gameplay

- the kids play in first person
- the kids can walk, run, and sprint (with limited stamina)
  - sprinting is fast enough to escape the cougar in a pinch but not fast enough to outrun it
  - faster movements create more noise
  - when low on stamina the kid will pant while the stamina recovers with more noise the lower the stamina and tapering off as the kid catches their breath
- the kids can hide in and under certain objects
  - akin to Alien Isolation's hide mechanic
- the kids can hold their breath to completely mask their sound profile when hiding 
- the kids can craft and lay traps based on items around the building
- the kids can fit into small spaces to use as shortcuts between areas

## Goal

Create a browser game in a pseudo-realistic style with PS2 era visuals. Start with a "practice" mode with the mechanics of each character side. Each side should have selectable cosmetics to customize their avatar (cougar or kid). It should run at a fixed 60fps with variable resolution options. It should support xbox and dualsense controllers. There should be three primary maps:

- suburban house
  - three floors
  - has a basement
  - has a living room
  - bedrooms are upstairs
  - living space is downstairs
  - basement is finished with an unfinished garage
  - goal is to escape from the front door, the back door, or the garage
    - opening the garage should take a while and the cougar should hear it opening
- apartment complex
  - three floors with multiple apartments with multiple rooms each
  - has an elevator
  - has a staircase
  - has a lobby
  - has a roof
  - apartments have balconies that can be used to sneak between them
  - apartments can be locked from the inside to avoid the cougar
  - there is a vent system that the cougar can use to get around faster between apartments
  - goal is to get out of the apartment complex through the front lobby
- mansion
  - large, multiroom house
  - two floors
  - has a den
  - has a living room
  - has a front door and a back door
  - has a cuckoo clock that can be used as a distraction
  - lots of large spaces with lots of set pieces that can be used to hide in or around
