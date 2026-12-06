// Artists people added (D-169, D-170, D-165) in the fixtures: every profile gets `submitted` and `submittedBy` last,
// as the backend writes them. The demo submissions of fixture-extras.json say who suggested them, and two of them
// carry works uploaded with the profile form: pictures stored by us (`uploaded: true`, no credit) and tracks that
// are their own clips (`clipId`), so the web mocks show a profile with uploaded works and audio.

/** Who suggested each demo submission (by name, as in fixture-extras.json); the V1-form artists stay `null`. */
export const SUBMITTED_BY = {'Мідний папір':'SELF','Тиха лінія':'OTHER','Чотири береги':'SELF'};

const uploadedImage = n => {
  const url = '/fixtures/img/extra-' + n + '.svg';
  return {url,thumbUrl:url,credit:null,uploaded:true};
};

/** The works of the demo submissions that have some: the clips of the profile become tracks of works. */
function demoWorks(profile) {
  const clips = profile.materials.clips;
  if (profile.name === 'Мідний папір') {
    return [
      ...clips.slice(0,2).map(clip => ({title:clip.title,year:2025,type:'SONG',url:null,image:null,clipId:clip.clipId})),
      {title:'Мідний папір (EP)',year:2024,type:'ALBUM',url:null,image:uploadedImage(1),clipId:null}
    ];
  }
  if (profile.name === 'Тиха лінія') {
    return [{title:'Польові записи над Інгулом',year:2023,type:'COMPOSITION',url:null,image:uploadedImage(2),clipId:null}];
  }
  return null;
}

/**
 * The profile with `submitted` (its pin is yellow) and `submittedBy` at the end, and the uploaded works of a demo
 * submission. Applying it again gives the same profile.
 */
export function withSubmission(profile, submitted) {
  const {submitted:_, submittedBy:__, ...rest} = profile;
  const works = submitted ? demoWorks(rest) : null;
  return {
    ...rest,
    ...(works && {materials:{...rest.materials,works}}),
    submitted:Boolean(submitted),
    submittedBy:submitted ? SUBMITTED_BY[rest.name] ?? null : null
  };
}
