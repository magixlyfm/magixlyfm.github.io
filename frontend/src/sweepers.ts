/**
 * Pre-produced Magixly radio sweepers (frontend/public/sweepers).
 * hit = seconds until the main impact lands, voiceEnd = seconds until the voice finishes.
 */
export interface Sweeper {
  file: string;
  hit: number;
  voiceEnd: number;
}

/** fx = no voice, only smooth risers and whooshes; the other pools contain spoken lines. */
export type SweeperPool = 'fx' | 'transition' | 'whisper' | 'station'
  /** What listeners do: the choice opens, the song changes (more energy, less, another style, the one they voted for), it stays, it is loved. */
  | 'poll' | 'up' | 'down' | 'new' | 'next' | 'stay' | 'love';

export const SWEEPERS: Record<SweeperPool, Sweeper[]> = {
  fx: [
    { file: '53_Transition_NoVoice_Riser.mp3', hit: 1.88, voiceEnd: 1.88 },
    { file: '57_FX_Whoosh_Deep.mp3', hit: 1.0, voiceEnd: 1.0 },
    { file: '58_FX_Whoosh_Bright.mp3', hit: 1.12, voiceEnd: 1.12 },
    { file: '59_FX_Rise_Hit.mp3', hit: 1.62, voiceEnd: 1.62 },
    { file: '65_FX_Long_Rise.mp3', hit: 2.12, voiceEnd: 2.12 },
    { file: '97_FX_Glide.mp3', hit: 1.14, voiceEnd: 1.14 },
    { file: '98_FX_Under.mp3', hit: 1.14, voiceEnd: 1.14 },
    { file: '99_FX_Sweep.mp3', hit: 1.04, voiceEnd: 1.04 },
    { file: '100_FX_Lift.mp3', hit: 1.04, voiceEnd: 1.04 },
    { file: '101_FX_Swell.mp3', hit: 1.06, voiceEnd: 1.06 },
    { file: '102_FX_Tide.mp3', hit: 1.44, voiceEnd: 1.44 },
    { file: '103_FX_Horizon.mp3', hit: 1.34, voiceEnd: 1.34 },
    { file: '104_FX_Silk.mp3', hit: 0.90, voiceEnd: 0.90 },
    { file: '105_FX_Bloom.mp3', hit: 0.94, voiceEnd: 0.94 },
    { file: '106_FX_Orbit.mp3', hit: 0.94, voiceEnd: 0.94 },
  ],
  transition: [
    { file: '07_Magixly_Radio_Both.mp3', hit: 1.5, voiceEnd: 2.83 },
    { file: '09_Non_Stop_Hits.mp3', hit: 2.56, voiceEnd: 3.63 },
    { file: '10_More_Music_More_Magic.mp3', hit: 2.16, voiceEnd: 3.48 },
    { file: '14_Coming_Up_Next.mp3', hit: 1.7, voiceEnd: 2.78 },
    { file: '17_Magixly_Both.mp3', hit: 0.75, voiceEnd: 1.77 },
    { file: '18_Magixly_Call_Response.mp3', hit: 2.71, voiceEnd: 4.04 },
    { file: '19_Are_You_Ready.mp3', hit: 3.21, voiceEnd: 4.54 },
    { file: '20_All_Day_All_Night.mp3', hit: 2.02, voiceEnd: 3.35 },
    { file: '21_Whos_Got_The_Music.mp3', hit: 2.32, voiceEnd: 3.65 },
    { file: '23_Louder.mp3', hit: 2.5, voiceEnd: 3.53 },
    { file: '24_Youre_In_The_Mix.mp3', hit: 2.42, voiceEnd: 3.54 },
    { file: '25_Good_Vibes_Only.mp3', hit: 2.03, voiceEnd: 3.36 },
    { file: '40_Transition_Magixly_Quick.mp3', hit: 0.38, voiceEnd: 1.4 },
    { file: '41_Transition_Magixly_Radio_Quick.mp3', hit: 0.49, voiceEnd: 1.81 },
    { file: '42_Transition_Magixly_Drop.mp3', hit: 1.62, voiceEnd: 1.22 },
    { file: '43_Transition_Magixly_Radio_Drop.mp3', hit: 2.14, voiceEnd: 1.54 },
    { file: '44_Transition_Lets_Go.mp3', hit: 2.36, voiceEnd: 1.94 },
    { file: '45_Transition_Dont_Stop.mp3', hit: 1.95, voiceEnd: 2.97 },
    { file: '46_Transition_Keep_It_Going.mp3', hit: 1.82, voiceEnd: 3.14 },
    { file: '47_Transition_Here_Comes_Next.mp3', hit: 3.06, voiceEnd: 2.56 },
    { file: '48_Transition_Back_To_Back.mp3', hit: 1.39, voiceEnd: 2.42 },
    { file: '49_Transition_Drop_It.mp3', hit: 3.04, voiceEnd: 2.42 },
    { file: '50_Transition_Stutter.mp3', hit: 2.71, voiceEnd: 2.05 },
    { file: '51_Transition_Whisper_Next.mp3', hit: 1.35, voiceEnd: 2.38 },
    { file: '52_Transition_Whisper_Drop.mp3', hit: 2.42, voiceEnd: 1.72 },
  ],
  whisper: [
    { file: '04_Magixly_Radio_Whisper.mp3', hit: 1.38, voiceEnd: 2.78 },
    { file: '26_Close_Your_Eyes_Whisper.mp3', hit: 2.86, voiceEnd: 4.19 },
    { file: '27_Can_You_Hear_It_Whisper.mp3', hit: 2.36, voiceEnd: 3.39 },
    { file: '28_Afraid_Of_The_Dark_Whisper.mp3', hit: 3.39, voiceEnd: 4.71 },
    { file: '29_Listen_Closely_Whisper.mp3', hit: 3.09, voiceEnd: 4.42 },
    { file: '30_The_Night_Is_Yours_Whisper.mp3', hit: 3.4, voiceEnd: 4.73 },
    { file: '31_Take_A_Deep_Breath_Whisper.mp3', hit: 3.69, voiceEnd: 5.02 },
    { file: '32_Do_You_Believe_Whisper.mp3', hit: 3.39, voiceEnd: 4.72 },
    { file: '33_About_To_Start_Whisper.mp3', hit: 3.24, voiceEnd: 4.56 },
    { file: '34_Something_Is_Coming_Whisper.mp3', hit: 3.9, voiceEnd: 5.23 },
    { file: '35_Let_The_Music_Take_You_Whisper.mp3', hit: 3.21, voiceEnd: 4.54 },
    { file: '36_Are_You_Still_Awake_Whisper.mp3', hit: 3.58, voiceEnd: 4.61 },
    { file: '37_Countdown_Whisper.mp3', hit: 5.16, voiceEnd: 6.49 },
    { file: '38_Lights_Off_Volume_Up_Whisper.mp3', hit: 5.43, voiceEnd: 6.76 },
    { file: '39_Make_A_Wish_Whisper.mp3', hit: 2.88, voiceEnd: 4.21 },
  ],
  station: [
    { file: '01_Magixly_Short_Male.mp3', hit: 0.5, voiceEnd: 1.53 },
    { file: '02_Magixly_Short_Female.mp3', hit: 0.84, voiceEnd: 1.65 },
    { file: '03_Magixly_Stutter_Male.mp3', hit: 1.04, voiceEnd: 2.07 },
    { file: '05_Magixly_Radio_Male.mp3', hit: 2.42, voiceEnd: 3.75 },
    { file: '06_Magixly_Radio_Female.mp3', hit: 1.04, voiceEnd: 2.17 },
    { file: '08_Youre_Listening_To.mp3', hit: 1.28, voiceEnd: 2.6 },
    { file: '11_Feel_The_Magic.mp3', hit: 2.22, voiceEnd: 3.03 },
    { file: '12_Turn_It_Up.mp3', hit: 2.96, voiceEnd: 3.98 },
    { file: '13_The_Magic_Never_Stops.mp3', hit: 2.57, voiceEnd: 3.9 },
    { file: '16_Station_ID_Long.mp3', hit: 5.4, voiceEnd: 6.72 },
  ],
  poll: [
    { file: '68_Vote_Not_Feeling_It.mp3', hit: 1.19, voiceEnd: 1.91 },
    { file: '69_Vote_Time_To_Vote.mp3', hit: 0.45, voiceEnd: 2.27 },
    { file: '70_Vote_Something_Else.mp3', hit: 1.69, voiceEnd: 2.42 },
    { file: '86_Vote_Keep_Or_Change.mp3', hit: 1.47, voiceEnd: 2.19 },
  ],
  up: [
    { file: '71_Up_Turn_Up_The_Energy.mp3', hit: 2.34, voiceEnd: 1.72 },
    { file: '72_Up_Faster_Louder.mp3', hit: 2.28, voiceEnd: 1.62 },
    { file: '73_Up_Hold_On_Tight.mp3', hit: 2.42, voiceEnd: 1.62 },
    { file: '87_Up_Make_Some_Noise.mp3', hit: 1.99, voiceEnd: 1.29 },
    { file: '88_Up_Here_We_Go.mp3', hit: 1.63, voiceEnd: 0.88 },
  ],
  down: [
    { file: '74_Down_Slow_It_Down.mp3', hit: 2.77, voiceEnd: 2.07 },
    { file: '75_Down_Just_Relax.mp3', hit: 3.17, voiceEnd: 2.47 },
    { file: '76_Down_Take_It_Easy.mp3', hit: 1.99, voiceEnd: 1.39 },
    { file: '89_Down_Lights_Low.mp3', hit: 3.21, voiceEnd: 2.51 },
    { file: '90_Down_Breathe.mp3', hit: 2.41, voiceEnd: 1.71 },
  ],
  new: [
    { file: '77_New_You_Asked_For_It.mp3', hit: 1.41, voiceEnd: 2.44 },
    { file: '78_New_Switch_It_Up.mp3', hit: 2.06, voiceEnd: 1.40 },
    { file: '79_New_Different.mp3', hit: 2.70, voiceEnd: 2.10 },
    { file: '80_New_Plot_Twist.mp3', hit: 2.03, voiceEnd: 1.33 },
    { file: '91_New_Fresh.mp3', hit: 1.75, voiceEnd: 1.05 },
  ],
  next: [
    { file: '77_New_You_Asked_For_It.mp3', hit: 1.41, voiceEnd: 2.44 },
    { file: '88_Up_Here_We_Go.mp3', hit: 1.63, voiceEnd: 0.88 },
    { file: '92_New_Next_One.mp3', hit: 2.22, voiceEnd: 1.52 },
  ],
  stay: [
    { file: '81_Stay_Keeping_This_One.mp3', hit: 0.33, voiceEnd: 1.26 },
    { file: '82_Stay_The_Song_Stays.mp3', hit: 0.49, voiceEnd: 1.63 },
    { file: '93_Stay_It_Stays.mp3', hit: 0.32, voiceEnd: 0.98 },
    { file: '94_Stay_More_Of_This.mp3', hit: 0.49, voiceEnd: 1.32 },
  ],
  love: [
    { file: '83_Love_You_Love_This.mp3', hit: 1.12, voiceEnd: 2.01 },
    { file: '84_Love_This_One_Is_A_Hit.mp3', hit: 0.86, voiceEnd: 1.94 },
    { file: '85_Love_Good_Choice.mp3', hit: 0.22, voiceEnd: 1.10 },
    { file: '95_Love_Good_Taste.mp3', hit: 0.86, voiceEnd: 2.07 },
    { file: '96_Love_Everybody.mp3', hit: 1.12, voiceEnd: 2.39 },
  ],
};
