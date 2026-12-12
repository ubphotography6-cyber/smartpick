export function ProductSkeletonGrid({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="bg-white rounded-[16px] border border-[#EFE6DD] overflow-hidden shadow-sm animate-pulse"
        >
          <div className="aspect-[4/3] bg-[#F5ECE4]" />
          <div className="p-3 sm:p-4 space-y-3">
            <div className="h-4 bg-[#F5ECE4] rounded-md w-11/12" />
            <div className="h-4 bg-[#F5ECE4] rounded-md w-2/3" />
            <div className="flex items-center gap-2 pt-1">
              <div className="h-5 bg-[#F5ECE4] rounded-md w-16" />
              <div className="h-4 bg-[#F5ECE4] rounded-md w-12" />
            </div>
            <div className="h-11 bg-[#F5ECE4] rounded-xl w-full mt-2" />
          </div>
        </div>
      ))}
    </div>
  );
}
