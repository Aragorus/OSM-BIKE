// Cycling adaptations using native NPCs at outdoor road stops.
export const QUESTS=[
  {
    "title": "A Dispatch for Goldshire",
    "mapId": 0,
    "location": "road-northshire",
    "giver": {
      "id": "79970",
      "tile": "0/32/48",
      "name": "Marshal McBride",
      "point": [
        -113.54,
        83.77,
        -8963.54
      ],
      "approach": [
        -113.54,
        82.74,
        -8930.21
      ]
    },
    "target": {
      "id": "80334",
      "tile": "0/31/49",
      "name": "Marshal Dughan",
      "point": [
        63.54,
        55.85,
        -9459.37
      ],
      "approach": [
        43.07,
        57.11,
        -9426.63
      ]
    },
    "briefing": "Carry McBride’s dispatch to Marshal Dughan in Goldshire.",
    "id": "a-dispatch-for-goldshire",
    "timed": false
  },
  {
    "title": "The Missing Dispatch Satchel",
    "mapId": 0,
    "location": "road-northshire",
    "giver": {
      "id": "79970",
      "tile": "0/32/48",
      "name": "Marshal McBride",
      "point": [
        -113.54,
        83.77,
        -8963.54
      ],
      "approach": [
        -113.54,
        82.74,
        -8930.21
      ]
    },
    "target": {
      "id": "80334",
      "tile": "0/31/49",
      "name": "Marshal Dughan",
      "point": [
        63.54,
        55.85,
        -9459.37
      ],
      "approach": [
        43.07,
        57.11,
        -9426.63
      ]
    },
    "pickup": {
      "name": "Dispatch satchel",
      "prop": "satchel",
      "point": [
        -55.21,
        66.21,
        -9326.04
      ]
    },
    "briefing": "Pick up the dispatch satchel along the road and take it to Marshal Dughan.",
    "id": "the-missing-dispatch-satchel",
    "timed": false
  },
  {
    "title": "A Ride to Sentinel Hill",
    "mapId": 0,
    "location": "road-goldshire",
    "giver": {
      "id": "80334",
      "tile": "0/31/49",
      "name": "Marshal Dughan",
      "point": [
        63.54,
        55.85,
        -9459.37
      ],
      "approach": [
        73.96,
        56.06,
        -9434.37
      ]
    },
    "target": {
      "id": "66975",
      "tile": "0/30/51",
      "name": "Gryan Stoutmantle",
      "point": [
        967.71,
        41.42,
        -10542.71
      ],
      "approach": [
        955.21,
        40.75,
        -10513.54
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          8,
          102,
          202,
          302,
          402,
          502,
          702,
          1301,
          1501
        ],
        "hairTexture": 119907
      }
    },
    "briefing": "Ride into Westfall and check in with Gryan Stoutmantle near Sentinel Hill.",
    "id": "a-ride-to-sentinel-hill",
    "timed": false
  },
  {
    "title": "The Militia’s Spare Parts",
    "mapId": 0,
    "location": "road-sentinelhill",
    "giver": {
      "id": "66975",
      "tile": "0/30/51",
      "name": "Gryan Stoutmantle",
      "point": [
        967.71,
        41.42,
        -10542.71
      ],
      "approach": [
        957.29,
        41,
        -10517.71
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          8,
          102,
          202,
          302,
          402,
          502,
          702,
          1301,
          1501
        ],
        "hairTexture": 119907
      }
    },
    "target": {
      "id": "89522",
      "tile": "0/30/51",
      "name": "Thor",
      "point": [
        1059.8643011811378,
        33.61823776377964,
        -10637.683272566917
      ]
    },
    "pickup": {
      "name": "Spare-parts crate",
      "prop": "crate",
      "point": [
        982.29,
        38.74,
        -10576.04
      ]
    },
    "briefing": "Collect the militia’s crate and bring it to Thor at the Sentinel Hill road entrance.",
    "id": "the-militia-s-spare-parts",
    "timed": false,
    "nextQuestId": "tools-for-lakeshire"
  },
  {
    "title": "News for Sen’jin",
    "mapId": 1,
    "location": "road-theden",
    "giver": {
      "id": "3444",
      "tile": "1/39/33",
      "name": "Zureetha Fargaze",
      "point": [
        -4238.54,
        38.03,
        -576.04
      ],
      "approach": [
        -4219.79,
        38.63,
        -603.12
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          8,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 121282
      }
    },
    "target": {
      "id": "6462",
      "tile": "1/41/33",
      "name": "Master Gadrin",
      "point": [
        -4696.87,
        36.73511961722488,
        -597.59
      ],
      "approach": [
        -4667.71,
        38.92983203359328,
        -605.21
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          3,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 122551
      }
    },
    "briefing": "Bring Zureetha’s report to Master Gadrin on the road near Sen’jin.",
    "id": "news-for-sen-jin",
    "timed": false
  },
  {
    "title": "Notes from the Valley",
    "mapId": 1,
    "location": "road-theden",
    "giver": {
      "id": "3444",
      "tile": "1/39/33",
      "name": "Zureetha Fargaze",
      "point": [
        -4238.54,
        38.03,
        -576.04
      ],
      "approach": [
        -4219.79,
        38.63,
        -603.12
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          8,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 121282
      }
    },
    "target": {
      "id": "6462",
      "tile": "1/41/33",
      "name": "Master Gadrin",
      "point": [
        -4696.87,
        36.73511961722488,
        -597.59
      ],
      "approach": [
        -4667.71,
        38.92983203359328,
        -605.21
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          3,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 122551
      }
    },
    "pickup": {
      "name": "Field notes",
      "prop": "scroll",
      "point": [
        -4469.79,
        42.2,
        -573.96
      ]
    },
    "briefing": "Recover the field notes on the road and deliver them to Master Gadrin.",
    "id": "notes-from-the-valley",
    "timed": false
  },
  {
    "title": "A Warning for Razor Hill",
    "mapId": 1,
    "location": "road-senjinvillage",
    "giver": {
      "id": "6462",
      "tile": "1/41/33",
      "name": "Master Gadrin",
      "point": [
        -4696.87,
        36.73511961722488,
        -597.59
      ],
      "approach": [
        -4659.37,
        39.21,
        -605.21
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          3,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 122551
      }
    },
    "target": {
      "id": "3396",
      "tile": "1/40/31",
      "name": "Orgnil Soulscar",
      "point": [
        -4736.46,
        9.33,
        296.88
      ],
      "approach": [
        -4746.87,
        9.92,
        265.63
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          7,
          110,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 121280
      }
    },
    "briefing": "Ride north to Razor Hill and pass Gadrin’s warning to Orgnil Soulscar.",
    "id": "a-warning-for-razor-hill",
    "timed": false
  },
  {
    "title": "Water for the Wind Riders",
    "mapId": 1,
    "location": "road-razorhill",
    "giver": {
      "id": "3396",
      "tile": "1/40/31",
      "name": "Orgnil Soulscar",
      "point": [
        -4736.46,
        9.33,
        296.88
      ],
      "approach": [
        -4746.87,
        9.92,
        265.63
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          7,
          110,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 121280
      }
    },
    "target": {
      "id": "6600",
      "tile": "1/40/28",
      "name": "Doras",
      "point": [
        -4380.766062006913,
        26.20534675006647,
        1334.6422192015423
      ]
    },
    "pickup": {
      "name": "Water barrel",
      "prop": "barrel",
      "point": [
        -4726.04,
        9.26,
        417.71
      ]
    },
    "briefing": "Collect the water barrel along the north road and deliver it to Doras outside Orgrimmar.",
    "id": "water-for-the-wind-riders",
    "timed": false,
    "nextQuestId": "orgrimmars-barrens-dispatch"
  },
  {
    "title": "A Harvest for the Abbey",
    "mapId": 0,
    "location": "road-northshire",
    "giver": {
      "id": "79949",
      "tile": "0/32/48",
      "name": "Merissa Stilwell",
      "point": [
        -113.54,
        83.43106821833854,
        -8952.572430793422
      ],
      "approach": [
        -120.25,
        82.09,
        -8922.57
      ]
    },
    "target": {
      "id": "79970",
      "tile": "0/32/48",
      "name": "Marshal McBride",
      "point": [
        -113.54,
        83.77,
        -8963.54
      ],
      "approach": [
        -120.25,
        82.09,
        -8922.57
      ]
    },
    "timed": false,
    "briefing": "The harvest is in, but the abbey guards cannot leave their posts. Carry Merissa’s provisions to Marshal McBride on the abbey road.",
    "description": "A good harvest means little if those keeping us safe go hungry. Take these provisions to the Marshal, and keep to the open road.",
    "id": "a-harvest-for-the-abbey"
  },
  {
    "title": "Fresh Bread for Goldshire",
    "mapId": 0,
    "location": "road-northshire",
    "giver": {
      "id": "79949",
      "tile": "0/32/48",
      "name": "Merissa Stilwell",
      "point": [
        -113.54,
        83.43106821833854,
        -8952.572430793422
      ],
      "approach": [
        -120.25,
        82.09,
        -8922.57
      ]
    },
    "target": {
      "id": "80334",
      "tile": "0/31/49",
      "name": "Marshal Dughan",
      "point": [
        63.54,
        55.85,
        -9459.37
      ],
      "approach": [
        43.07,
        57.11,
        -9426.63
      ]
    },
    "timed": true,
    "briefing": "Bring Merissa’s fresh bread to Marshal Dughan before it goes cold.",
    "description": "Goldshire’s watch has been on its feet since dawn. A basket of warm bread will do more for their spirits than another dispatch. Keep a steady pace, courier.",
    "id": "fresh-bread-for-goldshire"
  },
  {
    "title": "The Marshal’s Urgent Dispatch",
    "mapId": 0,
    "location": "road-northshire",
    "giver": {
      "id": "79970",
      "tile": "0/32/48",
      "name": "Marshal McBride",
      "point": [
        -113.54,
        83.77,
        -8963.54
      ],
      "approach": [
        -113.54,
        82.74,
        -8930.21
      ]
    },
    "target": {
      "id": "80334",
      "tile": "0/31/49",
      "name": "Marshal Dughan",
      "point": [
        63.54,
        55.85,
        -9459.37
      ],
      "approach": [
        43.07,
        57.11,
        -9426.63
      ]
    },
    "timed": true,
    "briefing": "Deliver the sealed dispatch to Marshal Dughan within the time limit.",
    "description": "The roads beyond Northshire have grown dangerous. Dughan needs this warning while there is still time to double the watch. Do not break the seal.",
    "id": "the-marshal-s-urgent-dispatch"
  },
  {
    "title": "The Long Road to Westfall",
    "mapId": 0,
    "location": "road-northshire",
    "giver": {
      "id": "79970",
      "tile": "0/32/48",
      "name": "Marshal McBride",
      "point": [
        -113.54,
        83.77,
        -8963.54
      ],
      "approach": [
        -113.54,
        82.74,
        -8930.21
      ]
    },
    "target": {
      "id": "66975",
      "tile": "0/30/51",
      "name": "Gryan Stoutmantle",
      "point": [
        967.71,
        41.42,
        -10542.71
      ],
      "approach": [
        955.21,
        40.75,
        -10513.54
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          8,
          102,
          202,
          302,
          402,
          502,
          702,
          1301,
          1501
        ],
        "hairTexture": 119907
      }
    },
    "timed": false,
    "briefing": "Ride through Elwynn Forest to Gryan Stoutmantle at Sentinel Hill.",
    "description": "The People’s Militia stands watch over Westfall. Let Stoutmantle know that Northshire remembers its friends. This is a long road; find a rhythm you can hold.",
    "id": "the-long-road-to-westfall"
  },
  {
    "title": "Relief for the People’s Militia",
    "mapId": 0,
    "location": "road-goldshire",
    "giver": {
      "id": "80334",
      "tile": "0/31/49",
      "name": "Marshal Dughan",
      "point": [
        63.54,
        55.85,
        -9459.37
      ],
      "approach": [
        73.96,
        56.06,
        -9434.37
      ]
    },
    "target": {
      "id": "66975",
      "tile": "0/30/51",
      "name": "Gryan Stoutmantle",
      "point": [
        967.71,
        41.42,
        -10542.71
      ],
      "approach": [
        955.21,
        40.75,
        -10513.54
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          8,
          102,
          202,
          302,
          402,
          502,
          702,
          1301,
          1501
        ],
        "hairTexture": 119907
      }
    },
    "timed": true,
    "briefing": "Get the watch’s relief orders to Gryan Stoutmantle before the next patrol.",
    "description": "Westfall’s patrols are stretched thin. These orders will help Stoutmantle place his riders where they are needed. Make for Sentinel Hill before the patrol sets out.",
    "id": "relief-for-the-people-s-militia"
  },
  {
    "title": "Ready for Takeoff",
    "mapId": 0,
    "location": "road-sentinelhill",
    "giver": {
      "id": "66975",
      "tile": "0/30/51",
      "name": "Gryan Stoutmantle",
      "point": [
        967.71,
        41.42,
        -10542.71
      ],
      "approach": [
        957.29,
        41,
        -10517.71
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          8,
          102,
          202,
          302,
          402,
          502,
          702,
          1301,
          1501
        ],
        "hairTexture": 119907
      }
    },
    "target": {
      "id": "89522",
      "tile": "0/30/51",
      "name": "Thor",
      "point": [
        1059.8643011811378,
        33.61823776377964,
        -10637.683272566917
      ]
    },
    "timed": true,
    "briefing": "Carry the flight orders to Thor before the gryphons depart.",
    "description": "Thor’s gryphons are almost ready. Take these orders down to the road entrance, and make certain he receives them before the next flight.",
    "id": "ready-for-takeoff",
    "nextQuestId": "tools-for-lakeshire"
  },
  {
    "title": "A Farseer’s Haste",
    "mapId": 1,
    "location": "road-theden",
    "giver": {
      "id": "3444",
      "tile": "1/39/33",
      "name": "Zureetha Fargaze",
      "point": [
        -4238.54,
        38.03,
        -576.04
      ],
      "approach": [
        -4219.79,
        38.63,
        -603.12
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          8,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 121282
      }
    },
    "target": {
      "id": "6462",
      "tile": "1/41/33",
      "name": "Master Gadrin",
      "point": [
        -4696.87,
        36.73511961722488,
        -597.59
      ],
      "approach": [
        -4667.71,
        38.92983203359328,
        -605.21
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          3,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 122551
      }
    },
    "timed": true,
    "briefing": "Deliver Zureetha’s sealed warning to Master Gadrin in time.",
    "description": "There is movement in the dust beyond the Valley. Gadrin must hear of it while the trail is fresh. Follow the road to Sen’jin and keep your eyes open.",
    "id": "a-farseer-s-haste"
  },
  {
    "title": "A Road Worth Knowing",
    "mapId": 1,
    "location": "road-theden",
    "giver": {
      "id": "3444",
      "tile": "1/39/33",
      "name": "Zureetha Fargaze",
      "point": [
        -4238.54,
        38.03,
        -576.04
      ],
      "approach": [
        -4219.79,
        38.63,
        -603.12
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          8,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 121282
      }
    },
    "target": {
      "id": "3396",
      "tile": "1/40/31",
      "name": "Orgnil Soulscar",
      "point": [
        -4736.46,
        9.33,
        296.88
      ],
      "approach": [
        -4746.87,
        9.92,
        265.63
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          7,
          110,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 121280
      }
    },
    "timed": false,
    "briefing": "Scout the open road from the Valley to Orgnil Soulscar at Razor Hill.",
    "description": "A rider who knows the land is worth more than a dozen hurried messengers. Follow the roads north and tell Orgnil what you have seen.",
    "id": "a-road-worth-knowing"
  },
  {
    "title": "Before the Next Watch",
    "mapId": 1,
    "location": "road-senjinvillage",
    "giver": {
      "id": "6462",
      "tile": "1/41/33",
      "name": "Master Gadrin",
      "point": [
        -4696.87,
        36.73511961722488,
        -597.59
      ],
      "approach": [
        -4659.37,
        39.21,
        -605.21
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          3,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 122551
      }
    },
    "target": {
      "id": "3396",
      "tile": "1/40/31",
      "name": "Orgnil Soulscar",
      "point": [
        -4736.46,
        9.33,
        296.88
      ],
      "approach": [
        -4746.87,
        9.92,
        265.63
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          7,
          110,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 121280
      }
    },
    "timed": true,
    "briefing": "Reach Orgnil Soulscar with Gadrin’s watch orders before time runs out.",
    "description": "The next watch must know which trails to cover. Carry my word to Orgnil in Razor Hill. A steady rider can beat the changing of the guard.",
    "id": "before-the-next-watch"
  },
  {
    "title": "Supplies on the Wing",
    "mapId": 1,
    "location": "road-razorhill",
    "giver": {
      "id": "3396",
      "tile": "1/40/31",
      "name": "Orgnil Soulscar",
      "point": [
        -4736.46,
        9.33,
        296.88
      ],
      "approach": [
        -4746.87,
        9.92,
        265.63
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          7,
          110,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 121280
      }
    },
    "target": {
      "id": "6600",
      "tile": "1/40/28",
      "name": "Doras",
      "point": [
        -4380.766062006913,
        26.20534675006647,
        1334.6422192015423
      ]
    },
    "timed": true,
    "briefing": "Deliver the wind-rider supply manifest to Doras in time.",
    "description": "Doras is preparing the next supply flight. This manifest must reach him before the wind riders take wing. Stay on the north road.",
    "id": "supplies-on-the-wing",
    "nextQuestId": "orgrimmars-barrens-dispatch"
  },
  {
    "title": "The Crossroads Courier",
    "mapId": 1,
    "location": "road-razorhill",
    "giver": {
      "id": "13167",
      "tile": "1/37/32",
      "name": "Sergra Darkthorn",
      "point": [
        -2653.12,
        95.87,
        -488.54
      ],
      "approach": [
        -2653.12,
        95.55,
        -521.87
      ]
    },
    "target": {
      "id": "13169",
      "tile": "1/38/33",
      "name": "Captain Thalo'thas Brightsun",
      "point": [
        -3652.4095456821337,
        11.252769702922826,
        -944.79
      ]
    },
    "timed": false,
    "briefing": "Carry Sergra’s scouting report to Captain Thalo’thas Brightsun by the docks in Ratchet.",
    "description": "The Barrens are vast, and word travels slowly without a good courier. Take this report east to Ratchet. You will find the captain outside, near the docks.",
    "id": "the-crossroads-courier"
  },
  {
    "title": "Tide and Time",
    "mapId": 1,
    "location": "road-razorhill",
    "giver": {
      "id": "13169",
      "tile": "1/38/33",
      "name": "Captain Thalo'thas Brightsun",
      "point": [
        -3652.4095456821337,
        11.252769702922826,
        -944.79
      ],
      "approach": [
        -3678.12,
        8.34,
        -953.12
      ]
    },
    "target": {
      "id": "13419",
      "tile": "1/36/32",
      "name": "Devrak",
      "point": [
        -2615.62,
        95.67,
        -430.21
      ]
    },
    "timed": true,
    "briefing": "Reach Devrak at the Crossroads before the next supply flight.",
    "description": "A ship can wait for the tide, but our inland supplies cannot. Bring this shipping notice to Devrak at the Crossroads before his next flight.",
    "id": "tide-and-time"
  },
  {
    "title": "Word Along the Gold Road",
    "mapId": 1,
    "location": "road-razorhill",
    "giver": {
      "id": "13419",
      "tile": "1/36/32",
      "name": "Devrak",
      "point": [
        -2615.62,
        95.67,
        -430.21
      ],
      "approach": [
        -2584.37,
        95.72,
        -396.87
      ]
    },
    "target": {
      "id": "3396",
      "tile": "1/40/31",
      "name": "Orgnil Soulscar",
      "point": [
        -4736.46,
        9.33,
        296.88
      ],
      "approach": [
        -4746.87,
        9.92,
        265.63
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          7,
          110,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 121280
      }
    },
    "timed": false,
    "briefing": "Take Devrak’s message along the open roads to Orgnil Soulscar.",
    "description": "The wind riders see much from above, but someone must carry the news below. Follow the road into Durotar and speak to Orgnil at Razor Hill.",
    "id": "word-along-the-gold-road"
  },
  {
    "id": "the-runaway-northshire-rabbit",
    "title": "The Runaway Northshire Rabbit",
    "mapId": 0,
    "location": "road-northshire",
    "giver": {
      "id": "79949",
      "tile": "0/32/48",
      "name": "Merissa Stilwell",
      "point": [
        -113.54,
        83.43106821833854,
        -8952.572430793422
      ],
      "approach": [
        -120.25,
        82.09,
        -8922.57
      ]
    },
    "target": {
      "id": "80334",
      "tile": "0/31/49",
      "name": "Marshal Dughan",
      "point": [
        63.54,
        55.85,
        -9459.37
      ],
      "approach": [
        43.07,
        57.11,
        -9426.63
      ]
    },
    "kind": "catch",
    "moving": {
      "name": "Runaway Rabbit",
      "species": "rabbit"
    },
    "timed": false,
    "briefing": "Catch the runaway rabbit on the road, then report to Marshal Dughan in Goldshire.",
    "description": "One of the abbey’s rabbits has slipped its pen and is bounding down the Goldshire road. Ride after it and stay within three metres for a moment to catch it gently. It runs when you approach, but even a rabbit needs to catch its breath. Once it is safe, let Marshal Dughan know."
  },
  {
    "id": "a-courier-on-horseback",
    "title": "A Courier on Horseback",
    "mapId": 0,
    "location": "road-northshire",
    "giver": {
      "id": "79970",
      "tile": "0/32/48",
      "name": "Marshal McBride",
      "point": [
        -113.54,
        83.77,
        -8963.54
      ],
      "approach": [
        -113.54,
        82.74,
        -8930.21
      ]
    },
    "target": {
      "id": "80334",
      "tile": "0/31/49",
      "name": "Marshal Dughan",
      "point": [
        63.54,
        55.85,
        -9459.37
      ],
      "approach": [
        43.07,
        57.11,
        -9426.63
      ]
    },
    "kind": "escort",
    "moving": {
      "name": "Mounted Stormwind Courier",
      "mount": "horse"
    },
    "timed": false,
    "briefing": "Follow the mounted courier from Northshire to Goldshire, then speak to Marshal Dughan.",
    "description": "A mounted courier is taking dispatches to Goldshire. Ride with her along the open road and see that she arrives safely. Stay close behind her horse; she will wait if you fall more than thirty metres back or ride too far ahead. Report to Marshal Dughan once you have both arrived."
  },
  {
    "id": "south-to-booty-bay",
    "title": "South to Booty Bay",
    "mapId": 0,
    "location": "road-goldshire",
    "giver": {
      "id": "80334",
      "tile": "0/31/49",
      "name": "Marshal Dughan",
      "point": [
        63.54,
        55.85,
        -9459.37
      ],
      "approach": [
        73.96,
        56.06,
        -9434.37
      ]
    },
    "target": {
      "id": "641",
      "tile": "0/31/59",
      "name": "Gringer",
      "point": [
        290.2851647009844,
        26.99120263521575,
        -14244.79
      ]
    },
    "expedition": true,
    "timed": false,
    "briefing": "Carry the watch’s coastal dispatch to Gringer at the Booty Bay road entrance.",
    "description": "This is a long expedition across the open roads of the Eastern Kingdoms. Carry the watch’s coastal dispatch to Gringer at the Booty Bay road entrance. Check the distance and climbing before you accept. There is no deadline: ride at your own pace, and pause whenever you need a rest. Your destination is an outdoor road stop near Booty Bay.",
    "nextQuestId": "booty-bays-inland-dispatch"
  },
  {
    "id": "the-long-road-to-menethil",
    "title": "The Long Road to Menethil",
    "mapId": 0,
    "location": "road-goldshire",
    "giver": {
      "id": "80334",
      "tile": "0/31/49",
      "name": "Marshal Dughan",
      "point": [
        63.54,
        55.85,
        -9459.37
      ],
      "approach": [
        73.96,
        56.06,
        -9434.37
      ]
    },
    "target": {
      "id": "9448",
      "tile": "0/33/39",
      "name": "Shellei Brondir",
      "point": [
        -745.2392745874984,
        9.887840026021642,
        -3722.2707904666067
      ]
    },
    "expedition": true,
    "timed": false,
    "briefing": "Carry Goldshire’s travel report to Shellei Brondir near Menethil Harbor.",
    "description": "This is a long expedition across the open roads of the Eastern Kingdoms. Carry Goldshire’s travel report to Shellei Brondir near Menethil Harbor. Check the distance and climbing before you accept. There is no deadline: ride at your own pace, and pause whenever you need a rest. Your destination is an outdoor road stop near Menethil Harbor.",
    "nextQuestId": "the-arathi-road-relay"
  },
  {
    "id": "beyond-the-northern-kingdoms",
    "title": "Beyond the Northern Kingdoms",
    "mapId": 0,
    "location": "road-northshire",
    "giver": {
      "id": "79970",
      "tile": "0/32/48",
      "name": "Marshal McBride",
      "point": [
        -113.54,
        83.77,
        -8963.54
      ],
      "approach": [
        -113.54,
        82.74,
        -8930.21
      ]
    },
    "target": {
      "id": "45435",
      "tile": "0/34/30",
      "name": "Bibilfaz Featherwhistle",
      "point": [
        -1473.013774302848,
        62.41338353952214,
        928.13
      ]
    },
    "expedition": true,
    "timed": false,
    "briefing": "Take Northshire’s dispatch to Bibilfaz Featherwhistle on the Chillwind Camp road.",
    "description": "This is a long expedition across the open roads of the Eastern Kingdoms. Take Northshire’s dispatch to Bibilfaz Featherwhistle on the Chillwind Camp road. Check the distance and climbing before you accept. There is no deadline: ride at your own pace, and pause whenever you need a rest. Your destination is an outdoor road stop near Chillwind Camp.",
    "nextQuestId": "a-dispatch-for-the-last-chapel"
  },
  {
    "id": "a-light-at-the-far-frontier",
    "title": "A Light at the Far Frontier",
    "mapId": 0,
    "location": "road-sentinelhill",
    "giver": {
      "id": "66975",
      "tile": "0/30/51",
      "name": "Gryan Stoutmantle",
      "point": [
        967.71,
        41.42,
        -10542.71
      ],
      "approach": [
        978.13,
        40.07,
        -10567.71
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          8,
          102,
          202,
          302,
          402,
          502,
          702,
          1301,
          1501
        ],
        "hairTexture": 119907
      }
    },
    "target": {
      "id": "53177",
      "tile": "0/42/27",
      "name": "Khaelyn Steelwing",
      "point": [
        -5650.472512934684,
        127.9395288594184,
        2223.7705943668034
      ]
    },
    "standalone": true,
    "expedition": true,
    "timed": false,
    "briefing": "Bring the militia’s distant patrol report to Khaelyn Steelwing near Light’s Hope Chapel.",
    "description": "This is a long expedition across the open roads of the Eastern Kingdoms. Bring the militia’s distant patrol report to Khaelyn Steelwing near Light’s Hope Chapel. Check the distance and climbing before you accept. There is no deadline: ride at your own pace, and pause whenever you need a rest. Your destination is an outdoor road stop near Light’s Hope Chapel."
  },
  {
    "id": "from-the-plaguelands-to-the-sea",
    "title": "From the Plaguelands to the Sea",
    "mapId": 0,
    "location": "road-lightshopechapel",
    "giver": {
      "id": "53177",
      "tile": "0/42/27",
      "name": "Khaelyn Steelwing",
      "point": [
        -5650.472512934684,
        127.9395288594184,
        2223.7705943668034
      ],
      "approach": [
        -5646.87,
        139.73,
        2265.63
      ]
    },
    "target": {
      "id": "641",
      "tile": "0/31/59",
      "name": "Gringer",
      "point": [
        290.2851647009844,
        26.99120263521575,
        -14244.79
      ]
    },
    "expedition": true,
    "timed": false,
    "briefing": "Cross the Eastern Kingdoms from Light’s Hope to Gringer near Booty Bay.",
    "description": "This is a long expedition across the open roads of the Eastern Kingdoms. Cross the Eastern Kingdoms from Light’s Hope to Gringer near Booty Bay. Check the distance and climbing before you accept. There is no deadline: ride at your own pace, and pause whenever you need a rest. Your destination is an outdoor road stop near Booty Bay.",
    "nextQuestId": "booty-bays-inland-dispatch"
  },
  {
    "id": "to-the-northwest-coast",
    "title": "To the Northwest Coast",
    "mapId": 1,
    "location": "road-razorhill",
    "giver": {
      "id": "13167",
      "tile": "1/37/32",
      "name": "Sergra Darkthorn",
      "point": [
        -2653.12,
        95.87,
        -488.54
      ],
      "approach": [
        -2653.12,
        95.55,
        -521.87
      ]
    },
    "target": {
      "id": "36537",
      "tile": "1/30/20",
      "name": "Caylais Moonfeather",
      "point": [
        383.1630555774649,
        13.732048816055979,
        6408.768300331096
      ]
    },
    "expedition": true,
    "timed": false,
    "briefing": "Bring the Crossroads road survey to Caylais Moonfeather near Auberdine.",
    "description": "This is a long expedition across the open roads of Kalimdor. Bring the Crossroads road survey to Caylais Moonfeather near Auberdine. Check the distance and climbing before you accept. There is no deadline: ride at your own pace, and pause whenever you need a rest. Your destination is an outdoor road stop near Auberdine.",
    "nextQuestId": "the-coast-and-the-canopy"
  },
  {
    "id": "a-dispatch-through-the-snow",
    "title": "A Dispatch Through the Snow",
    "mapId": 1,
    "location": "road-razorhill",
    "giver": {
      "id": "3396",
      "tile": "1/40/31",
      "name": "Orgnil Soulscar",
      "point": [
        -4736.46,
        9.33,
        296.88
      ],
      "approach": [
        -4746.87,
        9.92,
        265.63
      ],
      "outfit": {
        "visibleGeosets": [
          0,
          7,
          110,
          401,
          501,
          702,
          1301,
          1501
        ],
        "hairTexture": 121280
      }
    },
    "target": {
      "id": "42205",
      "tile": "1/40/19",
      "name": "Yugrek",
      "point": [
        -4618.16262869783,
        721.5559823071026,
        6730.38455283436
      ]
    },
    "expedition": true,
    "timed": false,
    "briefing": "Carry Orgnil’s sealed dispatch to Yugrek by the Everlook road entrance.",
    "description": "This is a long expedition across the open roads of Kalimdor. Carry Orgnil’s sealed dispatch to Yugrek by the Everlook road entrance. Check the distance and climbing before you accept. There is no deadline: ride at your own pace, and pause whenever you need a rest. Your destination is an outdoor road stop near Everlook.",
    "nextQuestId": "the-snowbound-grove-dispatch"
  },
  {
    "id": "word-beneath-the-northern-boughs",
    "title": "Word Beneath the Northern Boughs",
    "mapId": 1,
    "location": "road-razorhill",
    "giver": {
      "id": "13167",
      "tile": "1/37/32",
      "name": "Sergra Darkthorn",
      "point": [
        -2653.12,
        95.87,
        -488.54
      ],
      "approach": [
        -2653.12,
        95.55,
        -521.87
      ]
    },
    "target": {
      "id": "42339",
      "tile": "1/35/18",
      "name": "Faustron",
      "point": [
        -2207.1715527379465,
        468.840543820512,
        7621.524088755849
      ]
    },
    "expedition": true,
    "timed": false,
    "briefing": "Take Sergra’s trail report to Faustron on the Moonglade road.",
    "description": "This is a long expedition across the open roads of Kalimdor. Take Sergra’s trail report to Faustron on the Moonglade road. Check the distance and climbing before you accept. There is no deadline: ride at your own pace, and pause whenever you need a rest. Your destination is an outdoor road stop near Moonglade.",
    "nextQuestId": "from-the-grove-to-the-coast"
  },
  {
    "id": "the-long-southern-supply-road",
    "title": "The Long Southern Supply Road",
    "mapId": 1,
    "location": "road-razorhill",
    "giver": {
      "id": "13169",
      "tile": "1/38/33",
      "name": "Captain Thalo'thas Brightsun",
      "point": [
        -3652.4095456821337,
        11.252769702922826,
        -944.79
      ],
      "approach": [
        -3678.12,
        8.34,
        -953.12
      ]
    },
    "target": {
      "id": "23276",
      "tile": "1/39/45",
      "name": "Bera Stonehammer",
      "point": [
        -3773.640860189945,
        8.369802474975586,
        -7215.3027948172985
      ]
    },
    "expedition": true,
    "timed": false,
    "briefing": "Carry Ratchet’s supply manifest south to Bera Stonehammer near Gadgetzan.",
    "description": "This is a long expedition across the open roads of Kalimdor. Carry Ratchet’s supply manifest south to Bera Stonehammer near Gadgetzan. Check the distance and climbing before you accept. There is no deadline: ride at your own pace, and pause whenever you need a rest. Your destination is an outdoor road stop near Gadgetzan.",
    "nextQuestId": "gadgetzans-northern-report"
  },
  {
    "id": "to-the-edge-of-silithus",
    "title": "To the Edge of Silithus",
    "mapId": 1,
    "location": "road-razorhill",
    "giver": {
      "id": "13167",
      "tile": "1/37/32",
      "name": "Sergra Darkthorn",
      "point": [
        -2653.12,
        95.87,
        -488.54
      ],
      "approach": [
        -2653.12,
        95.55,
        -521.87
      ]
    },
    "target": {
      "id": "42758",
      "tile": "1/30/44",
      "name": "Cloud Skydancer",
      "point": [
        718.3261167019203,
        40.37627144868361,
        -6822.492783368586
      ]
    },
    "standalone": true,
    "expedition": true,
    "timed": false,
    "briefing": "Ride to Cloud Skydancer near Cenarion Hold with the Crossroads expedition report.",
    "description": "This is a long expedition across the open roads of Kalimdor. Ride to Cloud Skydancer near Cenarion Hold with the Crossroads expedition report. Check the distance and climbing before you accept. There is no deadline: ride at your own pace, and pause whenever you need a rest. Your destination is an outdoor road stop near Cenarion Hold."
  },
  {
    "id": "across-desolace-to-the-western-sea",
    "title": "Across Desolace to the Western Sea",
    "mapId": 1,
    "location": "road-razorhill",
    "giver": {
      "id": "13167",
      "tile": "1/37/32",
      "name": "Sergra Darkthorn",
      "point": [
        -2653.12,
        95.87,
        -488.54
      ],
      "approach": [
        -2653.12,
        95.55,
        -521.87
      ]
    },
    "target": {
      "id": "27894",
      "tile": "1/25/35",
      "name": "Thalon",
      "point": [
        3076.7618192822324,
        33.00532605395508,
        -1695.9103100369364
      ]
    },
    "expedition": true,
    "timed": false,
    "briefing": "Take the western trail report to Thalon near Shadowprey Village.",
    "description": "This is a long expedition across the open roads of Kalimdor. Take the western trail report to Thalon near Shadowprey Village. Check the distance and climbing before you accept. There is no deadline: ride at your own pace, and pause whenever you need a rest. Your destination is an outdoor road stop near Shadowprey Village.",
    "nextQuestId": "west-coast-to-feralas"
  },
  {
    "id": "from-the-northern-coast-to-the-desert",
    "title": "From the Northern Coast to the Desert",
    "mapId": 1,
    "location": "road-auberdine",
    "giver": {
      "id": "36537",
      "tile": "1/30/20",
      "name": "Caylais Moonfeather",
      "point": [
        383.1630555774649,
        13.732048816055979,
        6408.768300331096
      ],
      "approach": [
        405.21,
        11.02,
        6428.13
      ]
    },
    "target": {
      "id": "23276",
      "tile": "1/39/45",
      "name": "Bera Stonehammer",
      "point": [
        -3773.640860189945,
        8.369802474975586,
        -7215.3027948172985
      ]
    },
    "expedition": true,
    "timed": false,
    "briefing": "Ride from Auberdine to Bera Stonehammer near Gadgetzan with the coastal trade dispatch.",
    "description": "This is a long expedition across the open roads of Kalimdor. Ride from Auberdine to Bera Stonehammer near Gadgetzan with the coastal trade dispatch. Check the distance and climbing before you accept. There is no deadline: ride at your own pace, and pause whenever you need a rest. Your destination is an outdoor road stop near Gadgetzan.",
    "nextQuestId": "gadgetzans-northern-report"
  },
  {
    "id": "tools-for-lakeshire",
    "title": "Tools for Lakeshire",
    "mapId": 0,
    "giver": {
      "id": "89522",
      "tile": "0/30/51",
      "name": "Thor",
      "point": [
        1059.8643011811378,
        33.61823776377964,
        -10637.683272566917
      ],
      "approach": [
        1098.08,
        33.85,
        -10626.63
      ]
    },
    "target": {
      "id": "10087",
      "tile": "0/36/49",
      "name": "Foreman Oslow",
      "point": [
        -2282.29,
        70.96563776919913,
        -9320.08844630989
      ]
    },
    "timed": false,
    "storyline": "Southern watch",
    "briefing": "The Westfall watch has spare tools. Carry Thor’s tool manifest to Foreman Oslow at the Lakeshire bridge road.",
    "description": "The Westfall watch has spare tools. Carry Thor’s tool manifest to Foreman Oslow at the Lakeshire bridge road. This is part of the Southern watch journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "a-bridge-to-darkshire",
    "location": "road-sentinelhill"
  },
  {
    "id": "a-bridge-to-darkshire",
    "title": "A Bridge to Darkshire",
    "mapId": 0,
    "location": "road-lakeshire",
    "giver": {
      "id": "10087",
      "tile": "0/36/49",
      "name": "Foreman Oslow",
      "point": [
        -2282.29,
        70.96563776919913,
        -9320.08844630989
      ],
      "approach": [
        -2290.62,
        70.19,
        -9263.54
      ]
    },
    "target": {
      "id": "4209",
      "tile": "0/34/51",
      "name": "Felicia Maline",
      "point": [
        -1278.6935270573347,
        38.206416470182205,
        -10533.799217091266
      ]
    },
    "timed": false,
    "storyline": "Southern watch",
    "briefing": "With the Lakeshire repairs reported, take Oslow’s bridge inspection notes south to Felicia Maline outside Darkshire.",
    "description": "With the Lakeshire repairs reported, take Oslow’s bridge inspection notes south to Felicia Maline outside Darkshire. This is part of the Southern watch journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "the-nethergarde-road-watch"
  },
  {
    "id": "the-nethergarde-road-watch",
    "title": "The Nethergarde Road Watch",
    "mapId": 0,
    "location": "road-darkshire",
    "giver": {
      "id": "4209",
      "tile": "0/34/51",
      "name": "Felicia Maline",
      "point": [
        -1278.6935270573347,
        38.206416470182205,
        -10533.799217091266
      ],
      "approach": [
        -1255.21,
        32.37,
        -10551.04
      ]
    },
    "target": {
      "id": "2702",
      "tile": "0/38/52",
      "name": "Alexandra Constantine",
      "point": [
        -3338.669530691937,
        64.59366426102689,
        -11009.240469308064
      ]
    },
    "timed": false,
    "storyline": "Southern watch",
    "briefing": "Carry Darkshire’s patrol report through the eastern marsh road to Alexandra Constantine at the Nethergarde approach.",
    "description": "Carry Darkshire’s patrol report through the eastern marsh road to Alexandra Constantine at the Nethergarde approach. This is part of the Southern watch journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "sealed-for-the-southern-coast"
  },
  {
    "id": "sealed-for-the-southern-coast",
    "title": "Sealed for the Southern Coast",
    "mapId": 0,
    "location": "road-nethergardekeep",
    "giver": {
      "id": "2702",
      "tile": "0/38/52",
      "name": "Alexandra Constantine",
      "point": [
        -3338.669530691937,
        64.59366426102689,
        -11009.240469308064
      ],
      "approach": [
        -3380.08,
        62.42,
        -11001.04
      ]
    },
    "target": {
      "id": "641",
      "tile": "0/31/59",
      "name": "Gringer",
      "point": [
        290.2851647009844,
        26.99120263521575,
        -14244.79
      ]
    },
    "timed": false,
    "storyline": "Southern watch",
    "briefing": "Bring the frontier dispatch to Gringer outside Booty Bay. The coastal watch will send word back inland.",
    "description": "Bring the frontier dispatch to Gringer outside Booty Bay. The coastal watch will send word back inland. This is part of the Southern watch journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "booty-bays-inland-dispatch"
  },
  {
    "id": "booty-bays-inland-dispatch",
    "title": "Booty Bay’s Inland Dispatch",
    "mapId": 0,
    "giver": {
      "id": "641",
      "tile": "0/31/59",
      "name": "Gringer",
      "point": [
        290.2851647009844,
        26.99120263521575,
        -14244.79
      ],
      "approach": [
        321.88,
        25.25,
        -14244.79
      ]
    },
    "target": {
      "id": "10087",
      "tile": "0/36/49",
      "name": "Foreman Oslow",
      "point": [
        -2282.29,
        70.96563776919913,
        -9320.08844630989
      ]
    },
    "timed": false,
    "storyline": "Southern watch",
    "briefing": "Carry the port’s supply report inland to Foreman Oslow in Lakeshire. Ships will have to wait; this delivery stays in the Eastern Kingdoms.",
    "description": "Carry the port’s supply report inland to Foreman Oslow in Lakeshire. Ships will have to wait; this delivery stays in the Eastern Kingdoms. This is part of the Southern watch journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "a-bridge-to-darkshire",
    "location": "road-bootybay"
  },
  {
    "id": "a-coldridge-muster",
    "title": "A Coldridge Muster",
    "mapId": 0,
    "location": "road-anvilmar",
    "giver": {
      "id": "351",
      "tile": "0/31/43",
      "name": "Sten Stoutarm",
      "point": [
        331.11180418577146,
        383.15397864850314,
        -6228.865377514052
      ],
      "approach": [
        312.707,
        383.011,
        -6252.305
      ]
    },
    "target": {
      "id": "963",
      "tile": "0/30/43",
      "name": "Grelin Whitebeard",
      "point": [
        588.025594683131,
        385.718188457983,
        -6365.028712247418
      ]
    },
    "timed": false,
    "storyline": "Northern watch",
    "briefing": "Carry Sten’s muster roll to Grelin Whitebeard on the Coldridge Valley road.",
    "description": "Carry Sten’s muster roll to Grelin Whitebeard on the Coldridge Valley road. This is part of the Northern watch journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "beyond-the-valley-gate"
  },
  {
    "id": "beyond-the-valley-gate",
    "title": "Beyond the Valley Gate",
    "mapId": 0,
    "location": "road-coldridgevalley",
    "giver": {
      "id": "963",
      "tile": "0/30/43",
      "name": "Grelin Whitebeard",
      "point": [
        588.025594683131,
        385.718188457983,
        -6365.028712247418
      ],
      "approach": [
        572.3064912314815,
        385.87784561578945,
        -6368.062412215644
      ]
    },
    "target": {
      "id": "203",
      "tile": "0/32/42",
      "name": "Tharek Blackstone",
      "point": [
        -481.29191805859097,
        397.56952360994677,
        -5571.504627549573
      ]
    },
    "timed": false,
    "storyline": "Northern watch",
    "briefing": "The valley patrol is ready. Take Grelin’s report through the pass to Tharek Blackstone in Kharanos.",
    "description": "The valley patrol is ready. Take Grelin’s report through the pass to Tharek Blackstone in Kharanos. This is part of the Northern watch journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "word-through-the-mountain-pass"
  },
  {
    "id": "word-through-the-mountain-pass",
    "title": "Word Through the Mountain Pass",
    "mapId": 0,
    "location": "road-kharanos",
    "giver": {
      "id": "203",
      "tile": "0/32/42",
      "name": "Tharek Blackstone",
      "point": [
        -481.29191805859097,
        397.56952360994677,
        -5571.504627549573
      ],
      "approach": [
        -481.487,
        396.98,
        -5602.495
      ]
    },
    "target": {
      "id": "8259",
      "tile": "0/37/42",
      "name": "Thorgrum Borrelson",
      "point": [
        -2903.12,
        339.7,
        -5398.96
      ]
    },
    "timed": false,
    "storyline": "Northern watch",
    "briefing": "Bring the Kharanos road report to Thorgrum Borrelson outside Thelsamar.",
    "description": "Bring the Kharanos road report to Thorgrum Borrelson outside Thelsamar. This is part of the Northern watch journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "the-wetlands-supply-ledger"
  },
  {
    "id": "the-wetlands-supply-ledger",
    "title": "The Wetlands Supply Ledger",
    "mapId": 0,
    "location": "road-thelsamar",
    "giver": {
      "id": "8259",
      "tile": "0/37/42",
      "name": "Thorgrum Borrelson",
      "point": [
        -2903.12,
        339.7,
        -5398.96
      ],
      "approach": [
        -2940.62,
        325.89,
        -5363.54
      ]
    },
    "target": {
      "id": "9448",
      "tile": "0/33/39",
      "name": "Shellei Brondir",
      "point": [
        -745.2392745874984,
        9.887840026021642,
        -3722.2707904666067
      ]
    },
    "timed": false,
    "storyline": "Northern watch",
    "briefing": "Carry the mountain supply ledger north through the Wetlands to Shellei Brondir near Menethil Harbor.",
    "description": "Carry the mountain supply ledger north through the Wetlands to Shellei Brondir near Menethil Harbor. This is part of the Northern watch journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "the-arathi-road-relay"
  },
  {
    "id": "the-arathi-road-relay",
    "title": "The Arathi Road Relay",
    "mapId": 0,
    "giver": {
      "id": "9448",
      "tile": "0/33/39",
      "name": "Shellei Brondir",
      "point": [
        -745.2392745874984,
        9.887840026021642,
        -3722.2707904666067
      ],
      "approach": [
        -746.87,
        7.87,
        -3765.62
      ]
    },
    "target": {
      "id": "11263",
      "tile": "0/36/34",
      "name": "Cedrik Prose",
      "point": [
        -2413.54,
        59.85,
        -1453.12
      ]
    },
    "timed": false,
    "storyline": "Northern watch",
    "briefing": "Menethil’s dispatch must continue by road. Bring it to Cedrik Prose at Refuge Pointe.",
    "description": "Menethil’s dispatch must continue by road. Bring it to Cedrik Prose at Refuge Pointe. This is part of the Northern watch journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "a-warning-for-chillwind",
    "location": "road-menethilharbor"
  },
  {
    "id": "a-warning-for-chillwind",
    "title": "A Warning for Chillwind",
    "mapId": 0,
    "location": "road-refugepointe",
    "giver": {
      "id": "11263",
      "tile": "0/36/34",
      "name": "Cedrik Prose",
      "point": [
        -2413.54,
        59.85,
        -1453.12
      ],
      "approach": [
        -2438.54,
        56,
        -1476.04
      ]
    },
    "target": {
      "id": "45435",
      "tile": "0/34/30",
      "name": "Bibilfaz Featherwhistle",
      "point": [
        -1473.013774302848,
        62.41338353952214,
        928.13
      ]
    },
    "timed": false,
    "storyline": "Northern watch",
    "briefing": "Carry Refuge Pointe’s warning to Bibilfaz Featherwhistle on the Chillwind Camp road.",
    "description": "Carry Refuge Pointe’s warning to Bibilfaz Featherwhistle on the Chillwind Camp road. This is part of the Northern watch journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "a-dispatch-for-the-last-chapel"
  },
  {
    "id": "a-dispatch-for-the-last-chapel",
    "title": "A Dispatch for the Last Chapel",
    "mapId": 0,
    "giver": {
      "id": "45435",
      "tile": "0/34/30",
      "name": "Bibilfaz Featherwhistle",
      "point": [
        -1473.013774302848,
        62.41338353952214,
        928.13
      ],
      "approach": [
        -1476.04,
        63.46,
        898.96
      ]
    },
    "target": {
      "id": "53177",
      "tile": "0/42/27",
      "name": "Khaelyn Steelwing",
      "point": [
        -5650.472512934684,
        127.9395288594184,
        2223.7705943668034
      ],
      "approach": [
        -5646.87,
        139.73,
        2265.63
      ]
    },
    "timed": false,
    "storyline": "Northern watch",
    "briefing": "The northern watch needs one final courier. Take Chillwind’s report to Khaelyn Steelwing at Light’s Hope Chapel.",
    "description": "The northern watch needs one final courier. Take Chillwind’s report to Khaelyn Steelwing at Light’s Hope Chapel. This is part of the Northern watch journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "location": "road-chillwindcamp"
  },
  {
    "id": "provisions-for-brill",
    "title": "Provisions for Brill",
    "mapId": 0,
    "location": "road-deathknell",
    "giver": {
      "id": "28708",
      "tile": "0/28/28",
      "name": "Deathguard Saltain",
      "point": [
        1588.54,
        89.11277170908156,
        1886.993602937049
      ],
      "approach": [
        1588.54,
        92.36066815144767,
        1861.17
      ]
    },
    "target": {
      "id": "38291",
      "tile": "0/31/27",
      "name": "Mrs. Winters",
      "point": [
        275.0535,
        34.11,
        2247.9735
      ]
    },
    "timed": false,
    "storyline": "Forsaken frontier",
    "briefing": "Take Saltain’s provisions list from Deathknell to Mrs. Winters on the road through Brill.",
    "description": "Take Saltain’s provisions list from Deathknell to Mrs. Winters on the road through Brill. This is part of the Forsaken frontier journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "the-sepulcher-supply-list"
  },
  {
    "id": "the-sepulcher-supply-list",
    "title": "The Sepulcher Supply List",
    "mapId": 0,
    "location": "road-brill",
    "giver": {
      "id": "38291",
      "tile": "0/31/27",
      "name": "Mrs. Winters",
      "point": [
        275.0535,
        34.11,
        2247.9735
      ],
      "approach": [
        301.04,
        34.11,
        2261.46
      ]
    },
    "target": {
      "id": "17626",
      "tile": "0/29/31",
      "name": "Karos Razok",
      "point": [
        1500.0444952887744,
        122.88971604815615,
        507.2686487433298
      ]
    },
    "timed": false,
    "storyline": "Forsaken frontier",
    "briefing": "Carry Brill’s sealed supply request to Karos Razok at the Sepulcher road stop.",
    "description": "Carry Brill’s sealed supply request to Karos Razok at the Sepulcher road stop. This is part of the Forsaken frontier journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "silverpines-eastern-dispatch"
  },
  {
    "id": "silverpines-eastern-dispatch",
    "title": "Silverpine’s Eastern Dispatch",
    "mapId": 0,
    "location": "road-thesepulcher",
    "giver": {
      "id": "17626",
      "tile": "0/29/31",
      "name": "Karos Razok",
      "point": [
        1500.0444952887744,
        122.88971604815615,
        507.2686487433298
      ],
      "approach": [
        1536.46,
        128.93,
        498.96
      ]
    },
    "target": {
      "id": "15299",
      "tile": "0/33/31",
      "name": "Zarise",
      "point": [
        -717.71,
        68.65574340784755,
        -43.1122002847911
      ]
    },
    "timed": false,
    "storyline": "Forsaken frontier",
    "briefing": "Bring the Silverpine patrol report east to Zarise at Tarren Mill.",
    "description": "Bring the Silverpine patrol report east to Zarise at Tarren Mill. This is part of the Forsaken frontier journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "a-report-for-hammerfall"
  },
  {
    "id": "a-report-for-hammerfall",
    "title": "A Report for Hammerfall",
    "mapId": 0,
    "location": "road-tarrenmill",
    "giver": {
      "id": "15299",
      "tile": "0/33/31",
      "name": "Zarise",
      "point": [
        -717.71,
        68.65574340784755,
        -43.1122002847911
      ],
      "approach": [
        -726.04,
        68.45,
        -17.71
      ]
    },
    "target": {
      "id": "11291",
      "tile": "0/38/33",
      "name": "Tor'gan",
      "point": [
        -3549.9290849494787,
        49.57306970037325,
        -1106.747087229136
      ]
    },
    "timed": false,
    "storyline": "Forsaken frontier",
    "briefing": "Carry Tarren Mill’s frontier report across the Hillsbrad and Arathi roads to Tor’gan near Hammerfall.",
    "description": "Carry Tarren Mill’s frontier report across the Hillsbrad and Arathi roads to Tor’gan near Hammerfall. This is part of the Forsaken frontier journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "the-northern-watch-converges"
  },
  {
    "id": "the-northern-watch-converges",
    "title": "The Northern Watch Converges",
    "mapId": 0,
    "location": "road-hammerfall",
    "giver": {
      "id": "11291",
      "tile": "0/38/33",
      "name": "Tor'gan",
      "point": [
        -3549.9290849494787,
        49.57306970037325,
        -1106.747087229136
      ],
      "approach": [
        -3545,
        52.93,
        -1065
      ]
    },
    "target": {
      "id": "53177",
      "tile": "0/42/27",
      "name": "Khaelyn Steelwing",
      "point": [
        -5650.472512934684,
        127.9395288594184,
        2223.7705943668034
      ],
      "approach": [
        -5646.87,
        139.73,
        2265.63
      ]
    },
    "timed": false,
    "storyline": "Forsaken frontier",
    "briefing": "Take Hammerfall’s road survey north to Khaelyn Steelwing at Light’s Hope. The frontier reports can continue together from there.",
    "description": "Take Hammerfall’s road survey north to Khaelyn Steelwing at Light’s Hope. The frontier reports can continue together from there. This is part of the Forsaken frontier journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline."
  },
  {
    "id": "orgrimmars-barrens-dispatch",
    "title": "Orgrimmar’s Barrens Dispatch",
    "mapId": 1,
    "giver": {
      "id": "6600",
      "tile": "1/40/28",
      "name": "Doras",
      "point": [
        -4380.766062006913,
        26.20534675006647,
        1334.6422192015423
      ],
      "approach": [
        -4369.79,
        26.03,
        1373.96
      ]
    },
    "target": {
      "id": "13167",
      "tile": "1/37/32",
      "name": "Sergra Darkthorn",
      "point": [
        -2653.12,
        95.87,
        -488.54
      ],
      "approach": [
        -2653.12,
        95.55,
        -521.87
      ]
    },
    "timed": false,
    "storyline": "Barrens relay",
    "briefing": "Bring the city’s patrol dispatch south to Sergra Darkthorn at the Crossroads.",
    "description": "Bring the city’s patrol dispatch south to Sergra Darkthorn at the Crossroads. This is part of the Barrens relay journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "the-taurajo-road-patrol",
    "location": "road-orgrimmar"
  },
  {
    "id": "the-taurajo-road-patrol",
    "title": "The Taurajo Road Patrol",
    "mapId": 1,
    "location": "road-razorhill",
    "giver": {
      "id": "13167",
      "tile": "1/37/32",
      "name": "Sergra Darkthorn",
      "point": [
        -2653.12,
        95.87,
        -488.54
      ],
      "approach": [
        -2657.29,
        95.69,
        -457.29
      ]
    },
    "target": {
      "id": "14136",
      "tile": "1/35/36",
      "name": "Kirge Sternhorn",
      "point": [
        -1925.5562377831172,
        95.78376679682339,
        -2350.2565062607355
      ]
    },
    "timed": false,
    "storyline": "Southern trails",
    "briefing": "Take the Crossroads patrol roster south to Kirge Sternhorn at Camp Taurajo.",
    "description": "Take the Crossroads patrol roster south to Kirge Sternhorn at Camp Taurajo. This is part of the Southern trails journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "word-for-the-first-mesa"
  },
  {
    "id": "word-for-the-first-mesa",
    "title": "Word for the First Mesa",
    "mapId": 1,
    "location": "road-camptaurajo",
    "giver": {
      "id": "14136",
      "tile": "1/35/36",
      "name": "Kirge Sternhorn",
      "point": [
        -1925.5562377831172,
        95.78376679682339,
        -2350.2565062607355
      ],
      "approach": [
        -1955.21,
        95.79,
        -2330.21
      ]
    },
    "target": {
      "id": "26558",
      "tile": "1/32/37",
      "name": "Grull Hawkwind",
      "point": [
        -255.21,
        50.183966764137786,
        -3000.213590804628
      ]
    },
    "timed": false,
    "storyline": "Southern trails",
    "briefing": "Carry Taurajo’s scouting notes west to Grull Hawkwind on the Camp Narache road.",
    "description": "Carry Taurajo’s scouting notes west to Grull Hawkwind on the Camp Narache road. This is part of the Southern trails journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "the-bloodhoof-trail-report"
  },
  {
    "id": "the-bloodhoof-trail-report",
    "title": "The Bloodhoof Trail Report",
    "mapId": 1,
    "location": "road-campnarache",
    "giver": {
      "id": "26558",
      "tile": "1/32/37",
      "name": "Grull Hawkwind",
      "point": [
        -255.21,
        50.183966764137786,
        -3000.213590804628
      ],
      "approach": [
        -261.46,
        51.84,
        -2963.54
      ]
    },
    "target": {
      "id": "26870",
      "tile": "1/32/36",
      "name": "Zarlman Two-Moons",
      "point": [
        -551.6444225410453,
        -9.446070692774057,
        -2248.686173500737
      ]
    },
    "timed": false,
    "storyline": "Southern trails",
    "briefing": "Take Grull’s trail report to Zarlman Two-Moons outside Bloodhoof Village.",
    "description": "Take Grull’s trail report to Zarlman Two-Moons outside Bloodhoof Village. This is part of the Southern trails journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "across-the-southern-barrens"
  },
  {
    "id": "across-the-southern-barrens",
    "title": "Across the Southern Barrens",
    "mapId": 1,
    "location": "road-bloodhoofvillage",
    "giver": {
      "id": "26870",
      "tile": "1/32/36",
      "name": "Zarlman Two-Moons",
      "point": [
        -551.6444225410453,
        -9.446070692774057,
        -2248.686173500737
      ],
      "approach": [
        -528.12,
        -9.46,
        -2215.62
      ]
    },
    "target": {
      "id": "50080",
      "tile": "1/31/40",
      "name": "Shyn",
      "point": [
        205.21,
        25.41,
        -4392.71
      ]
    },
    "timed": false,
    "storyline": "Southern trails",
    "briefing": "Carry the Mulgore travel report through Taurajo and west to Shyn at Camp Mojache.",
    "description": "Carry the Mulgore travel report through Taurajo and west to Shyn at Camp Mojache. This is part of the Southern trails journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "the-feralas-desert-manifest"
  },
  {
    "id": "the-feralas-desert-manifest",
    "title": "The Feralas Desert Manifest",
    "mapId": 1,
    "location": "road-campmojache",
    "giver": {
      "id": "50080",
      "tile": "1/31/40",
      "name": "Shyn",
      "point": [
        205.21,
        25.41,
        -4392.71
      ],
      "approach": [
        242.71,
        25.41,
        -4396.87
      ]
    },
    "target": {
      "id": "23276",
      "tile": "1/39/45",
      "name": "Bera Stonehammer",
      "point": [
        -3773.640860189945,
        8.369802474975586,
        -7215.3027948172985
      ],
      "approach": [
        -3803.12,
        10.78,
        -7228.12
      ]
    },
    "timed": false,
    "storyline": "Southern trails",
    "briefing": "Take Shyn’s Feralas supply manifest east to Bera Stonehammer on the Gadgetzan road.",
    "description": "Take Shyn’s Feralas supply manifest east to Bera Stonehammer on the Gadgetzan road. This is part of the Southern trails journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "gadgetzans-northern-report"
  },
  {
    "id": "feralass-western-road-report",
    "title": "Feralas’s Western Road Report",
    "mapId": 1,
    "location": "road-campmojache",
    "giver": {
      "id": "51302",
      "tile": "1/31/40",
      "name": "Loorana",
      "point": [
        194.325,
        25.41,
        -4390.62
      ],
      "approach": [
        225.43,
        25.44,
        -4395.52
      ]
    },
    "target": {
      "id": "27894",
      "tile": "1/25/35",
      "name": "Thalon",
      "point": [
        3076.7618192822324,
        33.00532605395508,
        -1695.9103100369364
      ],
      "approach": [
        3092.115714285714,
        30.947818599471034,
        -1672.4728571428573
      ]
    },
    "timed": false,
    "storyline": "Southern trails",
    "briefing": "Bring Loorana’s western travel report to Thalon at Shadowprey Village.",
    "description": "Bring Loorana’s western travel report to Thalon at Shadowprey Village. This is part of the Southern trails journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "west-coast-to-feralas"
  },
  {
    "id": "gadgetzans-northern-report",
    "title": "Gadgetzan’s Northern Report",
    "mapId": 1,
    "giver": {
      "id": "23276",
      "tile": "1/39/45",
      "name": "Bera Stonehammer",
      "point": [
        -3773.640860189945,
        8.369802474975586,
        -7215.3027948172985
      ],
      "approach": [
        -3803.12,
        10.78,
        -7228.12
      ]
    },
    "target": {
      "id": "14136",
      "tile": "1/35/36",
      "name": "Kirge Sternhorn",
      "point": [
        -1925.5562377831172,
        95.78376679682339,
        -2350.2565062607355
      ],
      "approach": [
        -1955.21,
        95.79,
        -2330.21
      ]
    },
    "timed": false,
    "storyline": "Southern trails",
    "briefing": "Carry Gadgetzan’s caravan report north to Kirge Sternhorn at Camp Taurajo.",
    "description": "Carry Gadgetzan’s caravan report north to Kirge Sternhorn at Camp Taurajo. This is part of the Southern trails journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "location": "road-gadgetzan",
    "nextQuestId": "word-for-the-first-mesa"
  },
  {
    "id": "the-coast-and-the-canopy",
    "title": "The Coast and the Canopy",
    "mapId": 1,
    "location": "road-auberdine",
    "giver": {
      "id": "36537",
      "tile": "1/30/20",
      "name": "Caylais Moonfeather",
      "point": [
        383.1630555774649,
        13.732048816055979,
        6408.768300331096
      ],
      "approach": [
        361.46,
        18.97,
        6386.46
      ]
    },
    "target": {
      "id": "32933",
      "tile": "1/32/26",
      "name": "Faldreas Goeth'Shael",
      "point": [
        -340.62,
        107.09,
        2759.38
      ],
      "approach": [
        -319.79,
        107.1,
        2778.13
      ]
    },
    "timed": false,
    "storyline": "Northern boughs",
    "briefing": "Carry the coastal watch’s report south from Caylais Moonfeather to Faldreas Goeth’Shael beside the Astranaar road.",
    "description": "Carry the coastal watch’s report south from Caylais Moonfeather to Faldreas Goeth’Shael beside the Astranaar road. This joins the northern road relay. Review the distance and climbing before accepting; there is no deadline.",
    "nextQuestId": "across-ashenvales-eastern-roads"
  },
  {
    "id": "a-watch-beneath-the-boughs",
    "title": "A Watch Beneath the Boughs",
    "mapId": 1,
    "location": "road-auberdine",
    "giver": {
      "id": "37060",
      "tile": "1/31/19",
      "name": "Gershala Nightwhisper",
      "point": [
        386.47086850868027,
        13.207881580857388,
        6410.424192278655
      ],
      "approach": [
        411.09084555370305,
        10.86,
        6440.259070772711
      ]
    },
    "target": {
      "id": "32933",
      "tile": "1/32/26",
      "name": "Faldreas Goeth'Shael",
      "point": [
        -340.62,
        107.09,
        2759.38
      ]
    },
    "timed": false,
    "storyline": "Northern boughs",
    "briefing": "Carry Gershala’s field notes south to Faldreas Goeth’Shael beside the Astranaar road.",
    "description": "Carry Gershala’s field notes south to Faldreas Goeth’Shael beside the Astranaar road. This is part of the Northern boughs journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "across-ashenvales-eastern-roads"
  },
  {
    "id": "across-ashenvales-eastern-roads",
    "title": "Across Ashenvale’s Eastern Roads",
    "mapId": 1,
    "location": "road-astranaar",
    "giver": {
      "id": "32933",
      "tile": "1/32/26",
      "name": "Faldreas Goeth'Shael",
      "point": [
        -340.62,
        107.09,
        2759.38
      ],
      "approach": [
        -319.79,
        107.1,
        2778.13
      ]
    },
    "target": {
      "id": "35195",
      "tile": "1/39/26",
      "name": "Jarrodenus",
      "point": [
        -3858.52569477425,
        88.88460974612923,
        2778.13
      ]
    },
    "timed": false,
    "storyline": "Northern boughs",
    "briefing": "Take Astranaar’s trail report east to Jarrodenus at Talrendis Point.",
    "description": "Take Astranaar’s trail report east to Jarrodenus at Talrendis Point. This is part of the Northern boughs journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "a-dispatch-over-the-high-pass"
  },
  {
    "id": "a-dispatch-over-the-high-pass",
    "title": "A Dispatch Over the High Pass",
    "mapId": 1,
    "location": "road-talrendispoint",
    "giver": {
      "id": "35195",
      "tile": "1/39/26",
      "name": "Jarrodenus",
      "point": [
        -3858.52569477425,
        88.88460974612923,
        2778.13
      ],
      "approach": [
        -3894.2314104481015,
        92.836035181233,
        2757.5696300637956
      ]
    },
    "target": {
      "id": "42205",
      "tile": "1/40/19",
      "name": "Yugrek",
      "point": [
        -4618.16262869783,
        721.5559823071026,
        6730.38455283436
      ]
    },
    "timed": false,
    "storyline": "Northern boughs",
    "briefing": "Carry the eastern forest dispatch north to Yugrek on the Everlook road.",
    "description": "Carry the eastern forest dispatch north to Yugrek on the Everlook road. This is part of the Northern boughs journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "the-snowbound-grove-dispatch"
  },
  {
    "id": "the-snowbound-grove-dispatch",
    "title": "The Snowbound Grove Dispatch",
    "mapId": 1,
    "giver": {
      "id": "42205",
      "tile": "1/40/19",
      "name": "Yugrek",
      "point": [
        -4618.16262869783,
        721.5559823071026,
        6730.38455283436
      ],
      "approach": [
        -4644.79,
        721.03,
        6721.88
      ]
    },
    "target": {
      "id": "42339",
      "tile": "1/35/18",
      "name": "Faustron",
      "point": [
        -2207.1715527379465,
        468.840543820512,
        7621.524088755849
      ]
    },
    "timed": false,
    "storyline": "Northern boughs",
    "briefing": "Take Everlook’s high-pass report to Faustron at the Moonglade road stop.",
    "description": "Take Everlook’s high-pass report to Faustron at the Moonglade road stop. This is part of the Northern boughs journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "from-the-grove-to-the-coast",
    "location": "road-everlook"
  },
  {
    "id": "from-the-grove-to-the-coast",
    "title": "From the Grove to the Coast",
    "mapId": 1,
    "giver": {
      "id": "42339",
      "tile": "1/35/18",
      "name": "Faustron",
      "point": [
        -2207.1715527379465,
        468.840543820512,
        7621.524088755849
      ],
      "approach": [
        -2228.12,
        462.6,
        7644.79
      ]
    },
    "target": {
      "id": "36537",
      "tile": "1/30/20",
      "name": "Caylais Moonfeather",
      "point": [
        383.1630555774649,
        13.732048816055979,
        6408.768300331096
      ],
      "approach": [
        401.04,
        10.89,
        6428.13
      ]
    },
    "timed": false,
    "storyline": "Northern boughs",
    "briefing": "Bring Moonglade’s trail survey west to Caylais Moonfeather near Auberdine.",
    "description": "Bring Moonglade’s trail survey west to Caylais Moonfeather near Auberdine. This is part of the Northern boughs journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "the-coast-and-the-canopy",
    "location": "road-moonglade"
  },
  {
    "id": "the-stonetalon-road-survey",
    "title": "The Stonetalon Road Survey",
    "mapId": 1,
    "location": "road-razorhill",
    "giver": {
      "id": "13167",
      "tile": "1/37/32",
      "name": "Sergra Darkthorn",
      "point": [
        -2653.12,
        95.87,
        -488.54
      ],
      "approach": [
        -2653.12,
        95.55,
        -521.87
      ]
    },
    "target": {
      "id": "32245",
      "tile": "1/30/30",
      "name": "Tharm",
      "point": [
        869.1331503078007,
        104.85548407700955,
        932.29
      ]
    },
    "timed": false,
    "storyline": "Western trail",
    "briefing": "Carry Sergra’s western road survey to Tharm outside Sun Rock Retreat.",
    "description": "Carry Sergra’s western road survey to Tharm outside Sun Rock Retreat. This is part of the Western trail journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "into-the-desolace-pass"
  },
  {
    "id": "into-the-desolace-pass",
    "title": "Into the Desolace Pass",
    "mapId": 1,
    "location": "road-sunrockretreat",
    "giver": {
      "id": "32245",
      "tile": "1/30/30",
      "name": "Tharm",
      "point": [
        869.1331503078007,
        104.85548407700955,
        932.29
      ],
      "approach": [
        912.74,
        104.49,
        933.87
      ]
    },
    "target": {
      "id": "26954",
      "tile": "1/29/31",
      "name": "Vahlarriel Demonslayer",
      "point": [
        1243.8619,
        163.74330677333333,
        100.11189999999999
      ]
    },
    "timed": false,
    "storyline": "Western trail",
    "briefing": "Bring the Stonetalon survey south to Vahlarriel Demonslayer near Nijel’s Point.",
    "description": "Bring the Stonetalon survey south to Vahlarriel Demonslayer near Nijel’s Point. This is part of the Western trail journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "desolaces-coastal-relay"
  },
  {
    "id": "desolaces-coastal-relay",
    "title": "Desolace’s Coastal Relay",
    "mapId": 1,
    "location": "road-nijelspoint",
    "giver": {
      "id": "26954",
      "tile": "1/29/31",
      "name": "Vahlarriel Demonslayer",
      "point": [
        1243.8619,
        163.74330677333333,
        100.11189999999999
      ],
      "approach": [
        1265.63,
        165.28,
        121.88
      ]
    },
    "target": {
      "id": "27894",
      "tile": "1/25/35",
      "name": "Thalon",
      "point": [
        3076.7618192822324,
        33.00532605395508,
        -1695.9103100369364
      ]
    },
    "timed": false,
    "storyline": "Western trail",
    "briefing": "Take the Desolace trail report down to Thalon on the Shadowprey Village road.",
    "description": "Take the Desolace trail report down to Thalon on the Shadowprey Village road. This is part of the Western trail journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "west-coast-to-feralas"
  },
  {
    "id": "west-coast-to-feralas",
    "title": "West Coast to Feralas",
    "mapId": 1,
    "giver": {
      "id": "27894",
      "tile": "1/25/35",
      "name": "Thalon",
      "point": [
        3076.7618192822324,
        33.00532605395508,
        -1695.9103100369364
      ],
      "approach": [
        3092.115714285714,
        30.947818599471034,
        -1672.4728571428573
      ]
    },
    "target": {
      "id": "50080",
      "tile": "1/31/40",
      "name": "Shyn",
      "point": [
        205.21,
        25.41,
        -4392.71
      ]
    },
    "timed": false,
    "storyline": "Western trail",
    "briefing": "Bring the coastal dispatch south to Shyn near Camp Mojache, where it joins the southern supply relay.",
    "description": "Bring the coastal dispatch south to Shyn near Camp Mojache, where it joins the southern supply relay. This is part of the Western trail journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline.",
    "nextQuestId": "the-feralas-desert-manifest",
    "location": "road-shadowpreyvillage"
  },
  {
    "id": "a-runner-for-dolanaar",
    "title": "A Runner for Dolanaar",
    "mapId": 1,
    "location": "road-aldrassil",
    "giver": {
      "id": "46205",
      "tile": "1/30/12",
      "name": "Conservator Ilthalaine",
      "point": [
        747.171181046084,
        1321.484101685805,
        10368.293062046605
      ],
      "approach": [
        757.29,
        1318.39,
        10394.79
      ]
    },
    "target": {
      "id": "46189",
      "tile": "1/30/13",
      "name": "Kal",
      "point": [
        916.1382112500668,
        1297.6600881280112,
        9768.219432911725
      ]
    },
    "timed": false,
    "storyline": "Teldrassil watch",
    "briefing": "Carry Ilthalaine’s woodland report from Shadowglen to Kal outside Dolanaar. This journey stays on Teldrassil; no sea crossing is required.",
    "description": "Carry Ilthalaine’s woodland report from Shadowglen to Kal outside Dolanaar. This journey stays on Teldrassil; no sea crossing is required. This is part of the Teldrassil watch journey. Review the distance and climbing before accepting; every hand-off is optional and has no deadline."
  }
];
