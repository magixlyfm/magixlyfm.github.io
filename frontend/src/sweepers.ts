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
export type SweeperPool = 'fx' | 'transition' | 'whisper' | 'station';

export const SWEEPERS: Record<SweeperPool, Sweeper[]> = {
  fx: [
    { file: '53_Transition_NoVoice_Riser.mp3', hit: 1.88, voiceEnd: 1.88 },
    { file: '57_FX_Whoosh_Deep.mp3', hit: 1.0, voiceEnd: 1.0 },
    { file: '58_FX_Whoosh_Bright.mp3', hit: 1.12, voiceEnd: 1.12 },
    { file: '59_FX_Rise_Hit.mp3', hit: 1.62, voiceEnd: 1.62 },
    { file: '65_FX_Long_Rise.mp3', hit: 2.12, voiceEnd: 2.12 },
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
};
